import { writeFile } from "node:fs/promises";
import { resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { connect, migrate } from "@habitat/db";
import { type CellStatus, DWELLING_TYPES, EXPORT_WINDOW_MONTHS } from "@habitat/shared";
import { PgBoss } from "pg-boss";
import { backfillLock } from "./backfill-lock.ts";
import { expectedErrorMessage, UsageError } from "./cli-errors.ts";
import { createPipeline } from "./composition.ts";
import { geocodersFor, geocodingServices } from "./geocoders.ts";
import { fetchHttpClient } from "./http/http-client.ts";
import { drizzleBatchJournal, type Geocoder, IncidentsWaiting, type IncidentSummary, LOCATION_PRECISIONS, type LocationPrecision, llmStagesFromEnv, ReprocessBudgetSpent, ReprocessInterrupted, type Resolution, type StageRunner, unmeasuredJudgeWarning } from "./incidents/index.ts";
import { housingCostReportText } from "./layers/index.ts";
import { listingsMinimumText } from "./listings-minimum-text.ts";
import { scanReportText } from "./scan-report-text.ts";
import { securityAnalysisText } from "./security-analysis-text.ts";
import { analysisRequestFrom, backfillBudgetFrom, backfillRequestFrom, photonServerFrom } from "./settings.ts";
import { GRAN_SANTA_FE_HISTORY, GRAN_SANTA_FE_SOURCES } from "./sources/index.ts";
import { GRAN_SANTA_FE, GRAN_SANTA_FE_CENSUS } from "./urban-areas/index.ts";

const EXPORT_DIRECTORY = fileURLToPath(new URL("../../web/public/data", import.meta.url));

/** The commands that work pg-boss jobs, assess-publication among them. */
const JOB_COMMANDS = new Set(["worker", "scan"]);

/** What `backfill` does without running the LLM stages. */
const BACKFILL_ACTIONS = new Set(["summary", "batch"]);

/** Where this command runs the LLM stages. */
function stageRunner(): StageRunner {
  if (JOB_COMMANDS.has(name)) return "jobs";
  return name === "backfill" && !BACKFILL_ACTIONS.has(args[0] ?? "") ? "backfill" : "command";
}

const [name = "", ...args] = process.argv.slice(2);

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is missing (see .env in the repo root).");

// Chosen from the environment here rather than in composition.ts, which receives them: see docs/adr/0005.
// The budget is read by the commands that use it, so a wrong one stops no other.
const backfillBudgetUsd = () => backfillBudgetFrom(process.env.BACKFILL_BUDGET_USD);
const { db, close } = connect(url);
const lock = backfillLock(db);
const llm = llmStagesFromEnv(process.env, stageRunner(), {
  journal: drizzleBatchJournal(db, name === "backfill" ? "backfill" : "monthly"),
  beforePaying: name === "backfill" ? lock.check : undefined,
});
const jobs = new PgBoss(url);
jobs.on("error", (error) => console.error(error));
const http = fetchHttpClient();
/** Read by the commands that geocode, so a wrong `PHOTON_URL` stops no other. The same ones each time: they remember the towns they looked up. */
let geocoders: Geocoder[] | undefined;
const readGeocoders = () =>
  (geocoders ??= geocodersFor(GRAN_SANTA_FE, geocodingServices(db, { http, photon: photonServerFrom(process.env.PHOTON_URL) })));
const pipeline = createPipeline(db, {
  exportDirectory: () => EXPORT_DIRECTORY,
  http,
  jobs,
  llm,
  history: GRAN_SANTA_FE_HISTORY,
  backfillBudgetUsd,
  lock,
  geocoders: readGeocoders,
  urbanArea: GRAN_SANTA_FE,
});

/** Starts pg-boss and this process's stage workers, for the commands that run jobs. */
async function startJobs() {
  await jobs.start();
  await pipeline.startWorkers();
}

/** A file as the operator wrote it: pnpm runs the script from the package's folder, and a relative path is the operator's. */
const operatorPath = (file: string) => resolvePath(process.env.INIT_CWD ?? process.cwd(), file);

/** Resolves on the first Ctrl+C or termination signal. */
const untilStopped = () =>
  new Promise<void>((resolve) => {
    process.once("SIGINT", () => resolve());
    process.once("SIGTERM", () => resolve());
  });

const commands: Record<string, (...args: string[]) => Promise<void>> = {
  migrate: () => migrate(db),
  /** Loads the Gran Santa Fe urban area, its census tracts and its configured Sources. */
  async seed() {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadCensus(GRAN_SANTA_FE.slug, GRAN_SANTA_FE_CENSUS);
    await pipeline.loadSources(GRAN_SANTA_FE_SOURCES);
  },
  /**
   * Exports the Incidents and the security Layer first, so that an urban area loaded before its source was recorded
   * does not keep them stale; the urban area export still fails the command in that case.
   */
  async export() {
    const { incidents, scannedOn, olderThanWindow, securityLayer } = await pipeline.exportIncidentsAndLayer(GRAN_SANTA_FE.slug);
    console.log(`Exported ${incidents.length} Incidents of ${GRAN_SANTA_FE.slug} to ${EXPORT_DIRECTORY}; left out ${olderThanWindow} older than ${EXPORT_WINDOW_MONTHS} months`);
    console.log(scannedOn ? `Every feed was scanned up to ${scannedOn}.` : "Some feed has no scan that reached the end, so the web will not say up to when the Incidents are: run scan.");
    const pending = await pipeline.countPendingPublications();
    if (pending > 0) console.warn(`${pending} current Publications are not assessed yet, so their Incidents are missing from the map: run assess until it says "Assessed 0" before publishing.`);
    const cellsThatAre = (status: CellStatus) => securityLayer.cells.filter((cell) => cell.status === status).length;
    console.log(`Exported the security Layer: ${securityLayer.cells.length} Cells, ${cellsThatAre("banded")} with a Band and ${cellsThatAre("non_residential")} non-residential`);
    await pipeline.exportUrbanArea(GRAN_SANTA_FE.slug);
    console.log(`Exported the urban area ${GRAN_SANTA_FE.slug} to ${EXPORT_DIRECTORY}`);
  },
  /**
   * Measures what the security index leaves to decide: what the Incidents known only by neighborhood would change and how
   * much the map depends on each severity. It only reads the database; `--out` also writes the report as JSON.
   */
  async analyze(...args: string[]) {
    const { radiusMeters, out } = analysisRequestFrom(args);
    const report = await pipeline.analyzeSecurityIndex(GRAN_SANTA_FE.slug, { radiusMeters });
    console.log(securityAnalysisText(report));
    if (!out) return;
    const file = operatorPath(out);
    await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`\nReport written to ${file}`);
  },
  /**
   * Exports the housing cost Layer from a file with the listings active on a day (docs/housing-listings-file.md), once a
   * month. It says what it left out and why. When the file is of no use it fails and the Layer exported before stays.
   */
  async "housing-cost"(...args: string[]) {
    const [file] = args;
    if (!file || args.length > 1) throw new UsageError("Usage: housing-cost <listings.json>");
    const { layer, report } = await pipeline.exportHousingCostLayer(GRAN_SANTA_FE.slug, operatorPath(file));
    console.log(housingCostReportText(report));
    const withPrice = DWELLING_TYPES.map((type) => `${layer.byDwellingType[type].cells.filter(({ status }) => status === "banded").length} (${type})`);
    console.log(`Exported the housing cost Layer of ${layer.month} to ${EXPORT_DIRECTORY}. Cells with a price: ${withPrice.join(", ")}.`);
    if (layer.listingSource === "synthetic") console.warn("These listings are made up: the web says so, and publish:pages refuses this Layer.");
  },
  /**
   * Measures, over the same file that `housing-cost` takes, which minimum of listings gives stable prices, with the
   * criterion of ADR 0007. It only reads: the Layer and the configured minimum stay as they are.
   */
  async "analyze-housing-cost"(...args: string[]) {
    const [file] = args;
    if (!file || args.length > 1) throw new UsageError("Usage: analyze-housing-cost <listings.json>");
    console.log(listingsMinimumText(await pipeline.analyzeListingsMinimum(GRAN_SANTA_FE.slug, operatorPath(file))));
  },
  async setup() {
    await commands.migrate!();
    await commands.seed!();
    await commands.export!();
  },
  /** Loads the configured Sources, schedules their periodic scans and works the stage jobs until stopped. */
  async worker() {
    await pipeline.loadSources(GRAN_SANTA_FE_SOURCES);
    await startJobs();
    await pipeline.scheduleScans();
    await pipeline.scheduleAssessmentSweep();
    console.log("Pipeline worker running; Ctrl+C stops it.");
    await untilStopped();
    await jobs.stop({ graceful: true });
  },
  /** Scans one feed, or every configured feed, once and stores what it finds. It says which did not reach the end, to scan them again. */
  async scan(feedUrl?: string) {
    await startJobs();
    const { processed, failed, feeds } = await pipeline.scanNow(feedUrl ? [feedUrl] : undefined);
    console.log(`Ran ${processed} jobs, ${failed} failed.`);
    console.log(scanReportText(feeds));
    await jobs.stop({ graceful: true });
  },
  /**
   * Runs the LLM stages over up to `limit` Publications still unassessed, oldest first, leaving out
   * those an assess-publication job holds and the history (what was published before 2026-12-01, and what a
   * historical feed listed with no date), which is `backfill`'s. Then it geocodes and deduplicates the
   * Incidents they gave, exports, and prints the outcome and the spend so far. With an `anthropic:<model>:batch` stage
   * this is the way to process a backlog of current Publications at half price: batches run only here and in
   * `backfill`, never in the worker.
   */
  async assess(limit = "50") {
    // pg-boss is started only to read which Publications a job holds; this process works no jobs.
    await jobs.start();
    const { assessed, deferred } = await pipeline.assessPending(Number(limit)).finally(() => jobs.stop({ graceful: true }));
    const count = (outcome: string) => assessed.filter((a) => a.outcome === outcome).length;
    console.log(
      `Assessed ${assessed.length}: ${count("extracted")} with Incidents, ` +
        `${count("discarded")} discarded, ${count("filtered_out")} filtered out.`,
    );
    if (deferred.length > 0) console.log(`${deferred.length} deferred: the month's model budget is spent.`);
    await commands.place!();
    console.table(await pipeline.spendByStage());
  },
  /**
   * Assesses the 24 months of history already stored (the scans store it), on the backfill's one-off budget,
   * then geocodes, deduplicates, exports and prints what the run used and a summary per Source. It goes on from
   * where it stopped when run again. `backfill 2026-11-01` takes only what was published from that day on, and
   * `backfill max 20`, at most that many Publications; both go together, in that order. `backfill summary` only
   * prints the summary, and how far and when each feed was scanned. Run it with the worker stopped: two processes must not
   * deduplicate at once. When it stops because a batch was never confirmed, `backfill batch <id | none>` tells it
   * what the operator found.
   */
  async backfill(...args: string[]) {
    const request = backfillRequestFrom(args, GRAN_SANTA_FE_HISTORY.until);
    if (request.action === "batch") {
      await pipeline.resolveBatch(request.batchId);
      console.log("Settled: run backfill again.");
      return;
    }
    const budgetUsd = backfillBudgetUsd();
    if (request.action === "run") {
      console.log(`Models: ${llm.filter.name}, ${llm.classifier.name}, ${llm.extractor.name}, ${llm.judge.name}.`);
      const { assessed, deferred, geocoding, deduplication } = await pipeline.backfill({
        since: request.since,
        limit: request.limit,
        onRound: (count) => console.log(`${count} Publications assessed.`),
        onUsed(stages) {
          console.log(stages.length > 0 ? "This run used:" : "This run called no model.");
          if (stages.length > 0) console.table(stages.map(({ stage, model, calls, inputTokens, outputTokens, costUsd }) => ({ stage, model, calls, inputTokens, outputTokens, costUsd })));
        },
      });
      console.log(`Assessed ${assessed}. Geocoded: ${geocoding.placed} placed, ${geocoding.unresolved} unresolved, ${geocoding.dismissed} dismissed.`);
      console.log(`Deduplicated: ${deduplication.merged} merged, ${deduplication.possibleDuplicates} possible duplicates.`);
      if (deferred > 0) console.log(`${deferred} left unassessed, the oldest ones: the backfill's budget is spent.`);
      if (geocoding.deferred > 0) console.log(`${geocoding.deferred} wait for a geocoder that is down: run backfill again later.`);
      await commands.export!();
    }
    const { sources, total, spentUsd } = await pipeline.backfillSummary();
    console.table([...sources, total]);
    console.log(`Spent ${spentUsd.toFixed(2)} of the backfill's ${budgetUsd} USD.`);
    if (request.action === "summary") console.table((await pipeline.feeds()).map(({ url, scannedUntil, lastScannedAt }) => ({ feed: url, scannedUntil, lastScannedAt })));
  },
  /** Geocodes and deduplicates every Incident still waiting for those stages, such as those left while Georef was down, and exports. */
  async place() {
    const { geocoding, deduplication } = await pipeline.placeIncidents();
    console.log(
      `Geocoded: ${geocoding.placed} placed, ${geocoding.unresolved} unresolved, ${geocoding.dismissed} dismissed, ` +
        `${geocoding.deferred} waiting for a geocoder that is down. ` +
        `Deduplicated: ${deduplication.compared} compared, ${deduplication.merged} merged, ` +
        `${deduplication.possibleDuplicates} possible duplicates.`,
    );
    await commands.export!();
  },
  /** Lists the Incidents pending review, with what made them pending. */
  async pending() {
    const pending = await pipeline.pendingIncidents();
    console.table(
      pending.map((i) => ({
        id: i.id,
        reason: i.reviewReason,
        type: i.crimeType,
        date: i.occurredOn,
        place: i.locationText ?? i.neighborhood ?? i.localityHint,
        title: i.title,
        possibleDuplicateOf: i.possibleDuplicateOf ?? "",
        publications: i.publicationUrls.join(" "),
      })),
    );
    console.log(`${pending.length} pending. Resolve one with: resolve <id> confirm | dismiss | merge <into-id> | locate <lon> <lat> [precision]`);
  },
  /**
   * Resolves a pending Incident: `confirm` it (for a possible duplicate, it and its partner are distinct),
   * `dismiss` it, `merge` it into the Incident it duplicates, or `locate` it at a point (an address by
   * default) when no geocoder found its place. Then re-exports, so the map reflects the decision.
   */
  async resolve(id = "", action = "", ...rest: string[]) {
    const resolution = resolutionOf(action, rest);
    for (const given of resolution.action === "merge" ? [id, resolution.into] : [id]) {
      if (!UUID.test(given)) throw new UsageError(`"${given}" is not an Incident's id: copy it whole from the list that pending prints.`);
    }
    await pipeline.resolveIncident(id, resolution);
    if (action === "locate") await pipeline.placeIncidents();
    await commands.export!();
  },
  /**
   * Locates and compares again, with today's rules, the Incidents already processed, without reading their Publications
   * again. It only lists what would change, on the monthly model budget; `reprocess apply` stores it and re-exports.
   * What a person settled stands. Run it with the worker stopped.
   */
  async reprocess(...args: string[]) {
    const [mode] = args;
    if (args.length > 1 || (mode !== undefined && mode !== "apply")) throw new UsageError("Usage: reprocess [apply]");
    const report = await pipeline.reprocessIncidents({ apply: mode === "apply" }).catch((error: unknown) => {
      if (error instanceof ReprocessBudgetSpent || error instanceof ReprocessInterrupted) {
        throw new UsageError(`${error.message} Nothing was changed. What the model answered is kept: run it again once that is solved.`, { cause: error });
      }
      if (error instanceof IncidentsWaiting) throw new UsageError(`${error.message} Run place first.`, { cause: error });
      throw error;
    });
    const row = (i: IncidentSummary) => ({ date: i.occurredOn, type: i.crimeType, title: i.title, place: [i.locationText, i.neighborhood, i.localityHint].filter(Boolean).join(" / "), id: i.id });
    const list = (title: string, rows: object[]) => {
      console.log(`${title}: ${rows.length}`);
      if (rows.length > 0) console.table(rows);
    };
    list("Located differently", report.relocated.map(({ incident, from, to, geocoder }) => ({ ...row(incident), from: from ?? "no place", to, geocoder })));
    list("Dismissed, outside the urban area", report.dismissed.map(row));
    list("Merged, each pair one after the other", report.merged.flatMap(({ kept, absorbed }, i) => [{ pair: i + 1, "": "kept", ...row(kept) }, { pair: i + 1, "": "absorbed", ...row(absorbed) }]));
    list("No longer a possible duplicate", report.settled.map(row));
    if (report.unchecked > 0) console.log(`${report.unchecked} could not be located again because a geocoder is down: run it again later.`);
    if (!report.applied) {
      console.log("Nothing was changed. To store this: reprocess apply");
      return;
    }
    await commands.export!();
  },
};

/** How an Incident's id is written; the database takes either letter case. */
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function resolutionOf(action: string, args: string[]): Resolution {
  switch (action) {
    case "confirm":
    case "dismiss":
      return { action };
    case "merge":
      if (!args[0]) break;
      return { action, into: args[0] };
    case "locate": {
      const [longitude, latitude] = args.slice(0, 2).map(Number);
      const precision = (args[2] ?? "address") as LocationPrecision;
      if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || !LOCATION_PRECISIONS.includes(precision)) break;
      return { action, point: { longitude: longitude!, latitude: latitude! }, precision };
    }
  }
  throw new UsageError("Usage: resolve <id> confirm | dismiss | merge <into-id> | locate <longitude> <latitude> [precision]");
}

/** Whether this command geocodes and compares Incidents. */
const places =
  ["worker", "scan", "assess", "place", "reprocess"].includes(name) ||
  (name === "backfill" && !BACKFILL_ACTIONS.has(args[0] ?? "")) ||
  (name === "resolve" && args[1] === "locate");

const command = commands[name];
try {
  if (!command) throw new UsageError(`Unknown command "${name}". Options: ${Object.keys(commands).join(", ")}`);
  // Before the command starts, so that a wrong setting costs nothing.
  if (places) readGeocoders();
  const warning = places ? unmeasuredJudgeWarning(llm.judge) : undefined;
  if (warning) console.warn(warning);
  await command(...args);
} catch (error) {
  // An error the operator caused prints its message alone; any other surfaces with its stack trace.
  const message = expectedErrorMessage(error);
  if (message === undefined) throw error;
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
} finally {
  await close();
}
