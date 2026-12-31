import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { dayOf, housingCostLayerExportSchema } from "@habitat/shared";
import { assessmentFrom } from "../assessment-text.ts";
import { UsageError } from "../cli-errors.ts";
import { claudeLimitFrom } from "../incidents/index.ts";
import type { FeedScanReport } from "../jobs.ts";
import { waitingForGeocoderFrom } from "../placement-text.ts";
import { scanReportFrom } from "../scan-report-text.ts";
import { backUp, inDatabase } from "./backups.ts";
import { changesText, type ExportedFiles, type MapContent, mapContent, oddities } from "./comparison.ts";
import { type CommandOptions, type RefreshDeps, RefreshStopped } from "./ports.ts";

/** Prices read longer ago than this are read again. */
const PRICES_MAX_AGE_DAYS = 15;
/** A file of listings that a failed run left with no prices computed is used, instead of asking for another, while it is this recent. */
const LISTINGS_REUSED_FOR_MS = 24 * 60 * 60_000;
/** How many more times a feed that stops short is scanned. LT10 advances about three days each time. */
const MAX_REPEATS = 20;
const ASSESS_LOT = 20;
const DAY_MS = 24 * 60 * 60_000;

const DATA = "data/gran-santa-fe";
const FILES = { incidents: `${DATA}/incidents.json`, security: `${DATA}/security-layer.json`, prices: `${DATA}/housing-cost-layer.json` };
const PUBLIC = "apps/web/public";
const PAGES_BRANCH = "refs/heads/gh-pages";

/** `scan` runs with no model, so that it only stores the Publications: `assess` reads them. */
const NO_MODELS = { LLM_FILTER: "", LLM_CLASSIFIER: "", LLM_EXTRACTOR: "", LLM_DEDUPLICATOR: "", ANTHROPIC_API_KEY: "" };

type Mode = "ask" | "auto";
export type RefreshRequest = { mode?: Mode; prices: "when due" | "always" | "never" };

export function refreshRequestFrom(args: string[]): RefreshRequest {
  const usage = "Usage: pnpm refresh [--ask | --auto] [--prices | --no-prices]";
  const flag = { type: "boolean", default: false } as const;
  try {
    const { values } = parseArgs({ args, options: { ask: flag, auto: flag, prices: flag, "no-prices": flag } });
    if ((values.ask && values.auto) || (values.prices && values["no-prices"])) throw new UsageError(usage);
    return {
      mode: values.ask ? "ask" : values.auto ? "auto" : undefined,
      prices: values.prices ? "always" : values["no-prices"] ? "never" : "when due",
    };
  } catch (error) {
    throw new UsageError(usage, { cause: error });
  }
}

/**
 * A shell script that ends well when the program that `command` starts with is there and can be run, without running it.
 * `command` is a shell line, so variables and a `~` in the program's name count.
 */
export function programCheck(command: string): string {
  const [, program = ""] = /^\s*(?:\w+=(?:"[^"]*"|'[^']*'|[^\s"'])*\s+)*((?:"[^"]*"|'[^']*'|[^\s"';&|()<>`])+)/.exec(command) ?? [];
  // Of a path, `command -v` only tells that it exists.
  return `program=$(command -v ${program || "''"}) || exit 1; case "$program" in */*) [ -f "$program" ] && [ -x "$program" ];; esac`;
}

/** The flags that ask for the same thing, to start again with the answers already given. */
const flagsOf = (mode: Mode, { prices }: RefreshRequest) => [`--${mode}`, ...(prices === "always" ? ["--prices"] : prices === "never" ? ["--no-prices"] : [])];

/**
 * Updates the data, backs the database up and publishes the map (docs/updating-the-app.md), and returns the exit code.
 * Any step that fails stops it with a `RefreshStopped`, with nothing published, except a feed that could not be scanned and the prices,
 * which the summary tells. What each step does stays in the database or in files, so running it again goes on from there.
 */
export async function refresh(request: RefreshRequest, deps: RefreshDeps): Promise<number> {
  const { root, run, say, now, database } = deps;
  /** For the summary: what the operator should know, and what looks wrong enough not to publish without asking. */
  const notes: string[] = [];
  const warnings: string[] = [];

  async function step<T>(name: string, work: () => Promise<T>): Promise<T> {
    say(`\n== ${name}`);
    try {
      return await work();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new RefreshStopped(`\nStopped at "${name}": ${reason}\nNothing was published. Once that is solved, run pnpm refresh again: it goes on from what is already done.`, { cause: error });
    }
  }

  /** Runs a command that has to end well. */
  async function must(command: string, args: string[], options?: CommandOptions): Promise<string> {
    const { code, output, errors } = await run(command, args, options);
    if (code !== 0) throw new RefreshStopped(`\`${[command, ...args].join(" ")}\` failed (exit code ${code})${options?.output === "collect" ? `: ${errors.trim()}` : ", see above"}.`);
    return output;
  }
  const git = async (...args: string[]) => (await must("git", args, { output: "collect" })).trim();
  const pipeline = (...args: string[]): [string, string[]] => ["pnpm", ["-F", "@habitat/pipeline", "pipeline", ...args]];

  /** Runs a pipeline command that writes to the database or the exports, as long as nobody else may be doing it. */
  async function write(...args: string[]) {
    await database.checkLock();
    return run(...pipeline(...args));
  }

  async function chooseMode(): Promise<Mode> {
    if (!deps.interactive && request.mode !== "auto") {
      throw new RefreshStopped(request.mode === "ask" ? "--ask needs a terminal to ask on. Use --auto to publish without asking." : "There is no terminal to ask on: say --auto to publish without asking.");
    }
    if (request.mode) return request.mode;
    for (;;) {
      const answer = await deps.ask("Ask you before publishing, or go on alone to the end? [ask/auto] ");
      if (answer === undefined) throw new RefreshStopped("No answer, so nothing was done.");
      if (["ask", "auto"].includes(answer.trim().toLowerCase())) return answer.trim().toLowerCase() as Mode;
    }
  }

  async function check() {
    if ((await git("rev-parse", "--absolute-git-dir")) !== (await git("rev-parse", "--path-format=absolute", "--git-common-dir"))) throw new RefreshStopped("This is a worktree: run it in the main checkout.");
    const branch = await git("rev-parse", "--abbrev-ref", "HEAD");
    if (branch !== "main") throw new RefreshStopped(`The checkout is on ${branch}, not on main.`);
    const changes = await git("status", "--porcelain", "--untracked-files=normal");
    if (changes) throw new RefreshStopped(`The checkout has uncommitted changes:\n${changes}`);

    const start = "Start it with `docker compose --profile local start db`, or `pnpm dev` the first time.";
    const used = await database.identity().catch((cause: unknown) => {
      throw new RefreshStopped(`The database does not answer. ${start}`, { cause });
    });
    const container = await run(...inDatabase(`psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "${IDENTITY_QUERY}"`), { output: "collect" });
    if (container.code !== 0) throw new RefreshStopped(`The database's container does not answer. ${start}`);
    if (container.output.trim() !== used) throw new RefreshStopped("DATABASE_URL is not the database of docker compose, which is the one backed up.");

    say(`Models: ${deps.models().join(", ")}.`);
    await deps.checkSubscription?.();
    if (await arePricesDue()) {
      const problem = await listingsProblem();
      if (problem) say(`The prices are due, but ${problem}: they will not be updated.`);
    }
    say("All right.");
  }

  /** Whether new code came. */
  async function pull(): Promise<boolean> {
    const before = await git("rev-parse", "HEAD");
    await must("git", ["pull", "--ff-only"]);
    // The pull is fine with commits that were never pushed, and the map would be built from them.
    if ((await git("rev-parse", "HEAD")) !== (await git("rev-parse", "refs/remotes/origin/main"))) throw new RefreshStopped("main is not the same as origin/main: it has commits that were never pushed.");
    // Even with no new code: an earlier run may have stopped between the two.
    await must("pnpm", ["install", "--frozen-lockfile"]);
    return (await git("rev-parse", "HEAD")) !== before;
  }

  async function scan(): Promise<FeedScanReport[]> {
    const scanFeeds = async (...feed: string[]) => {
      await database.checkLock();
      const feeds = scanReportFrom(await must(...pipeline("scan", ...feed), { env: NO_MODELS }));
      if (feeds.length === 0) throw new RefreshStopped("scan did not say how any feed ended.");
      return feeds;
    };
    const reports = new Map((await scanFeeds()).map((feed) => [feed.feedUrl, feed]));
    for (const url of reports.keys()) {
      for (let repeat = 0; reports.get(url)!.outcome === "stopped_short" && repeat < MAX_REPEATS; repeat++) {
        for (const feed of await scanFeeds(url)) reports.set(url, feed);
      }
    }
    if ([...reports.values()].every(({ outcome }) => outcome === "failed")) warnings.push("No feed could be scanned, so no new Publication was looked for.");
    const pages = await database.pagesNotRead();
    if (pages > 0) notes.push(`${pages} PUBLICATIONS ARE MISSING: their pages could not be read. The next scan asks for them again.`);
    return [...reports.values()].filter(({ outcome }) => outcome !== "reached_end");
  }

  /** Runs a command that calls the model and locates the Incidents, and returns what it printed. */
  async function withModel(name: string, ...args: string[]): Promise<string> {
    const { code, output, errors } = await write(name, ...args);
    const limit = claudeLimitFrom(errors);
    if (code !== 0 && limit) throw new RefreshStopped(`the Claude subscription reached its limit (${limit}). What was read is kept: run it again when the limit renews.`);
    if (code !== 0) throw new RefreshStopped(`${name} failed (exit code ${code}), see above.`);
    const waiting = waitingForGeocoderFrom(output);
    if (waiting === undefined) throw new RefreshStopped(`${name} did not say how many Incidents it located.`);
    if (waiting > 0) throw new RefreshStopped(`${waiting} Incidents wait for a geocoder that is down, so they would be missing from the map. Try again later.`);
    return output;
  }

  async function assess() {
    let failed = 0;
    for (;;) {
      const output = await withModel("assess", String(ASSESS_LOT));
      const result = assessmentFrom(output);
      if (!result) throw new RefreshStopped("assess did not say how many Publications it read.");
      failed += result.failed;
      if (result.deferred > 0) throw new RefreshStopped(`the month's model budget is spent, with ${result.deferred} Publications left to read.`);
      if (result.assessed === 0) break;
    }
    if (failed > 0) notes.push(`${failed} PUBLICATIONS WERE GIVEN UP: the model could not answer for them, and they are not tried again.`);
    // assess leaves out those that a job holds, such as one an interrupted scan left waiting.
    const left = await database.unassessed();
    if (left > 0) throw new RefreshStopped(`${left} current Publications are still not read, because a job holds them. The next scan releases them.`);
  }

  const pricesFile = join(root, PUBLIC, FILES.prices);

  /** The day the local prices were read; `undefined` when there are none, or in a format the web no longer reads. */
  function pricesReadOn(): string | undefined {
    if (!existsSync(pricesFile)) return undefined;
    try {
      return housingCostLayerExportSchema.parse(JSON.parse(readFileSync(pricesFile, "utf8"))).readOn;
    } catch {
      return undefined;
    }
  }

  /** Why `publish:pages` would not take the local prices, or `undefined` when it would, or there are none. */
  async function pricesRefusal(): Promise<string | undefined> {
    if (!existsSync(pricesFile)) return undefined;
    const { code, errors } = await run("node", ["apps/web/scripts/check-data.ts"], { output: "collect" });
    if (code === 0) return undefined;
    // Whatever is wrong with another file stops the refresh when it publishes, before anything is pushed.
    return errors.includes(FILES.prices) ? errors.trim() : undefined;
  }

  async function arePricesDue(): Promise<boolean> {
    if (request.prices !== "when due") return request.prices === "always";
    const readOn = pricesReadOn();
    // The code or the grid may have changed, so prices of no use count as old too.
    return !readOn || (await pricesRefusal()) !== undefined || Date.parse(dayOf(now().toISOString())) - Date.parse(readOn) > PRICES_MAX_AGE_DAYS * DAY_MS;
  }

  /** Why the program that writes the listings cannot be run, as far as can be told without running it. */
  async function listingsProblem(): Promise<string | undefined> {
    if (!deps.listingsCommand) return "LISTINGS_COMMAND is not set in .env.local";
    const { code } = await run("sh", ["-c", programCheck(deps.listingsCommand)], { output: "collect" });
    return code === 0 ? undefined : "the program in LISTINGS_COMMAND cannot be run: it is not there, or is not executable";
  }

  /** Computes the prices from a file of listings. When it fails, or they cannot be published, the earlier ones stay. */
  async function computePrices(listings: string): Promise<string | undefined> {
    const earlier = existsSync(pricesFile) ? readFileSync(pricesFile) : undefined;
    const { code } = await write("housing-cost", listings);
    const problem = code === 0 ? await pricesRefusal() : `housing-cost failed (exit code ${code}), see above`;
    if (!problem) return undefined;
    if (earlier) writeFileSync(pricesFile, earlier);
    else rmSync(pricesFile, { force: true });
    return problem;
  }

  /** Reads the prices again. Returns why it could not. */
  async function updatePrices(): Promise<string | undefined> {
    const waiting = join(root, ".ignore/refresh/listings.json");
    const reading = `${waiting}.partial`;
    mkdirSync(dirname(waiting), { recursive: true });
    const compute = async () => {
      const problem = await computePrices(waiting);
      // The last one stays at hand, to measure the minimum of listings with analyze-housing-cost.
      if (!problem) renameSync(waiting, join(root, ".ignore/refresh/listings-used.json"));
      return problem;
    };
    if (existsSync(waiting) && now().getTime() - statSync(waiting).mtimeMs < LISTINGS_REUSED_FOR_MS) {
      say("Using the listings that an earlier run left ready.");
      if (!(await compute())) return undefined;
      say("They are of no use: asking for new ones.");
    }
    const missing = await listingsProblem();
    if (missing) return missing;
    rmSync(reading, { force: true });
    say("Asking for the listings: it can take a few minutes, and what the program says is shown here.");
    const { code } = await run("sh", ["-c", `${deps.listingsCommand} "$1"`, "sh", reading], { output: "terminal" });
    if (code !== 0) return `the program in LISTINGS_COMMAND failed (exit code ${code})`;
    if (!existsSync(reading)) return "the program in LISTINGS_COMMAND wrote no file";
    renameSync(reading, waiting);
    return compute();
  }

  async function prices() {
    if (await arePricesDue()) {
      const problem = await updatePrices();
      if (problem) notes.push(`THE PRICES WERE NOT UPDATED: ${problem}.`);
    } else {
      say(request.prices === "never" ? "Left as they are, as asked." : `Read on ${pricesReadOn()}: not due yet.`);
    }
    const refusal = await pricesRefusal();
    if (!refusal) return;
    const aside = join(root, ".ignore/refresh/housing-cost-layer-refused.json");
    mkdirSync(dirname(aside), { recursive: true });
    renameSync(pricesFile, aside);
    notes.push(`THE MAP GOES WITHOUT PRICES: the earlier ones can no longer be published. ${refusal}`);
  }

  /** The files published now, or `undefined` when nothing was ever published. */
  async function publishedFiles(): Promise<ExportedFiles | undefined> {
    if (!(await git("ls-remote", "origin", PAGES_BRANCH))) return undefined;
    await git("fetch", "--quiet", "origin", PAGES_BRANCH);
    const commit = await git("rev-parse", "FETCH_HEAD");
    const files = (await git("ls-tree", "-r", "--name-only", commit)).split("\n");
    const read = async (file: string) => (files.includes(file) ? git("show", `${commit}:${file}`) : undefined);
    return { incidents: await read(FILES.incidents), security: await read(FILES.security), prices: await read(FILES.prices) };
  }

  async function summarize(unfinished: FeedScanReport[]) {
    const local = (file: string) => (existsSync(join(root, PUBLIC, file)) ? readFileSync(join(root, PUBLIC, file), "utf8") : undefined);
    const current = mapContent({ incidents: local(FILES.incidents), security: local(FILES.security), prices: local(FILES.prices) });
    const files = await publishedFiles();
    let published: MapContent | undefined;
    try {
      published = files && mapContent(files);
      warnings.push(...oddities(current, published));
    } catch {
      warnings.push("What is published is in a format that cannot be compared with this.");
    }
    if (published || !files) for (const line of changesText(current, published)) say(line);
    say(`Pending review: ${await database.pendingReview()} Incidents, which are not on the map. To see them: pnpm -F @habitat/pipeline pipeline pending`);
    for (const feed of unfinished) {
      const how = feed.outcome === "failed" ? `COULD NOT BE SCANNED: ${feed.feedUrl} (${feed.error})` : `NOT SCANNED TO THE END: ${feed.feedUrl}`;
      say(`${how}. The Incidents' date did not move because of it: it says ${current.scannedOn ?? "nothing"}.`);
    }
    for (const note of notes) say(note);
    for (const warning of warnings) say(`WARNING: ${warning}`);
  }

  async function update(mode: Mode): Promise<number | "restart"> {
    if (await step("Bring main", pull)) return "restart";
    await step("Backup", async () => {
      await database.checkLock();
      await backUp(deps);
    });
    await step("Set the database up", async () => {
      const { code } = await write("setup");
      if (code !== 0) throw new RefreshStopped(`setup failed (exit code ${code}), see above.`);
    });
    // Before the scan: its jobs would compare the Incidents that a stopped run left waiting with the default judge, not the configured one.
    await step("Locate what an earlier run left", () => withModel("place"));
    const unfinished = await step("Look for new Publications", scan);
    await step("Read them with the model", assess);
    await step("Prices", prices);
    await step("Summary", () => summarize(unfinished));
    if (mode === "auto" && warnings.length > 0) {
      throw new RefreshStopped("\nNothing was published, because of the warnings above. Look at the map with `pnpm dev`; to publish it anyway, run pnpm refresh --ask.");
    }
    if (mode === "ask") {
      say("\nTo look at the map first: `pnpm dev` in another terminal, and http://localhost:5173.");
      const answer = await deps.ask("Publish it? [y/N] ");
      if (!/^\s*y(es)?\s*$/i.test(answer ?? "")) {
        say("Not published. The data stays updated on this machine: `pnpm publish:pages` publishes it, or run pnpm refresh again.");
        return 0;
      }
    }
    await step("Publish", async () => {
      await database.checkLock();
      await must("pnpm", ["publish:pages"]);
    });
    return 0;
  }

  const mode = await chooseMode();
  await step("Check what it needs", check);
  const result = await database.exclusively(() => update(mode));
  if (result !== "restart") return result;
  say("\nmain brought new code: starting again with it.");
  // Outside the lock, which the new process takes.
  return (await run("node", ["apps/pipeline/src/refresh/main.ts", ...flagsOf(mode, request)], { output: "terminal" })).code;
}

/** Tells one database from another, wherever it is asked from. */
export const IDENTITY_QUERY = "SELECT system_identifier || '/' || current_database() FROM pg_control_system()";
