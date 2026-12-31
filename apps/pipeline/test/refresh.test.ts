import { existsSync, readdirSync, rmSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UsageError } from "../src/cli-errors.ts";
import { refresh, refreshRequestFrom } from "../src/refresh/refresh.ts";
import { claudeStoppedText } from "../src/incidents/index.ts";
import { LIMIT_TEXT } from "./fake-claude.ts";
import { FEED, fakeMachine, NOW, PRICES, pricesOf, WALK } from "./fake-refresh.ts";

const PIPELINE = "pnpm -F @habitat/pipeline pipeline";
const LISTINGS = "sh -c read-listings";
const PUBLISH = "pnpm publish:pages";
const DUMP = "docker compose --profile local exec -T db sh -c pg_dump";
const LOCAL_PRICES = `apps/web/public/${PRICES}`;

let machine: ReturnType<typeof fakeMachine>;
beforeEach(() => {
  machine = fakeMachine();
});
afterEach(() => rmSync(machine.root, { recursive: true, force: true }));

const run = (...flags: string[]) => refresh(refreshRequestFrom(flags), machine.deps);
const isPublished = () => machine.ran(PUBLISH).length > 0;

describe("a refresh", () => {
  it("brings main, backs up, scans, reads and publishes, in that order", async () => {
    machine.lots = [20, 3];

    expect(await run("--auto")).toBe(0);

    const steps = ["git pull", "pnpm install", DUMP, `${PIPELINE} setup`, `${PIPELINE} place`, `${PIPELINE} scan`, `${PIPELINE} assess`, PUBLISH];
    expect(machine.calls.flatMap((call) => steps.filter((step) => call.startsWith(step)))).toEqual([
      "git pull", "pnpm install", DUMP, `${PIPELINE} setup`, `${PIPELINE} place`, `${PIPELINE} scan`, `${PIPELINE} assess`, `${PIPELINE} assess`, `${PIPELINE} assess`, PUBLISH,
    ]);
    expect(machine.questions).toEqual([]);
  });

  it("tells what changes in the map", async () => {
    machine.incidents = 103;

    await run("--auto");

    expect(machine.text()).toContain("Incidents: 103 (published: 100), 3 new and 0 gone. Searched for up to 2026-12-31 (published: 2026-12-29).");
    expect(machine.text()).toContain("Security Layer: 3 Cells with a Band (published: 2), 2 changed.");
    expect(machine.text()).toContain("Prices: 50 Cells (published: 50), 0 changed, read on 2026-12-26 (published: 2026-12-26).");
    expect(machine.text()).toContain("Pending review: 7 Incidents");
  });

  it("publishes the first time, with nothing to compare with", async () => {
    machine.published = undefined;

    expect(await run("--auto")).toBe(0);

    expect(isPublished()).toBe(true);
    expect(machine.text()).toContain("Nothing is published yet to compare with.");
  });

  it("starts again with the new code when main brought some, with the answers already given and the lock released", async () => {
    machine.remoteHead = "b2";
    machine.answers = ["auto"];
    const { run: command } = machine.deps;
    let wasBusy: boolean | undefined;
    machine.deps.run = (name, args, options) => {
      if (args[0]?.endsWith("refresh/main.ts")) wasBusy = machine.busy;
      return command(name, args, options);
    };

    expect(await run("--prices")).toBe(0);

    expect(machine.calls.at(-1)).toBe("node apps/pipeline/src/refresh/main.ts --auto --prices");
    expect(wasBusy).toBe(false);
    expect(machine.ran("pnpm install")).toHaveLength(1);
    expect(machine.ran(DUMP)).toEqual([]);
  });
});

describe("what it asks", () => {
  it("asks how to go on at the start, until it understands, and again before publishing", async () => {
    machine.answers = ["what?", " Ask ", "y"];

    expect(await run()).toBe(0);

    expect(machine.questions).toHaveLength(3);
    expect(isPublished()).toBe(true);
  });

  it.each([["n"], [""], [undefined]])("does not publish when the answer is %j", async (answer) => {
    machine.answers = [answer];

    expect(await run("--ask")).toBe(0);

    expect(isPublished()).toBe(false);
  });

  it("does nothing without a terminal, unless told to go on alone", async () => {
    machine.deps.interactive = false;

    await expect(run()).rejects.toThrow(/no terminal/);
    await expect(run("--ask")).rejects.toThrow(/needs a terminal/);
    expect(machine.calls).toEqual([]);

    expect(await run("--auto")).toBe(0);
  });

  it("does nothing when the terminal is closed instead of answering", async () => {
    await expect(run()).rejects.toThrow(/No answer/);
    expect(machine.calls).toEqual([]);
  });

  it.each([[["--ask", "--auto"]], [["--prices", "--no-prices"]], [["now"]], [["--force"]]])("refuses %j", (flags) => {
    expect(() => refreshRequestFrom(flags)).toThrow(UsageError);
  });
});

describe("what it checks before touching anything", () => {
  it.each<[string, () => void, RegExp]>([
    ["a worktree", () => (machine.isWorktree = true), /main checkout/],
    ["another branch", () => (machine.branch = "feat/x"), /on feat\/x, not on main/],
    ["uncommitted changes", () => (machine.changes = "?? new.txt"), /uncommitted changes:\n\?\? new\.txt/],
    ["a database that does not answer", () => (machine.deps.database.identity = () => Promise.reject(new Error("ECONNREFUSED"))), /database does not answer.*start db/],
    ["another database than the one it backs up", () => (machine.deps.database.identity = async () => "db-2"), /not the database of docker compose/],
    ["Claude without its subscription", () => (machine.deps.checkSubscription = () => Promise.reject(new Error("it is not logged in"))), /not logged in/],
    ["another run under way", () => (machine.busy = true), /already running/],
  ])("stops with %s", async (_, change, message) => {
    change();

    await expect(run("--auto")).rejects.toThrow(message);

    expect(machine.ran("git pull")).toEqual([]);
    expect(machine.ran(DUMP)).toEqual([]);
  });
});

describe("the check at the start", () => {
  it("shows the model of each stage", async () => {
    await run("--auto");

    expect(machine.said.find((text) => text.startsWith("Models:"))).toBe("Models: keyword, a-classifier, an-extractor, a-judge.");
  });

  it("stops when a model is not one it knows", async () => {
    machine.deps.models = () => {
      throw new Error('Unknown model "x"');
    };

    await expect(run("--auto")).rejects.toThrow(/Unknown model "x"/);
    expect(machine.ran("git pull")).toEqual([]);
  });

  it.each([
    ["due", ["--prices"], true],
    ["not due", [], false],
    ["left as they are", ["--no-prices"], false],
  ])("says that the program of the listings does not seem to be there, with prices %s", async (_, flags, says) => {
    machine.isProgramThere = false;

    await run("--auto", ...flags);

    const start = machine.said.slice(0, machine.said.indexOf("\n== Bring main")).join("\n");
    expect(start.includes("LISTINGS_COMMAND does not seem to be there")).toBe(says);
  });

  it("tries that program all the same, since only running it tells", async () => {
    machine.isProgramThere = false;

    await run("--auto", "--prices");

    expect(machine.ran(LISTINGS)).toHaveLength(1);
    expect(machine.localPrices()).toBe(machine.newPrices);
    expect(machine.text()).not.toMatch(/NOT UPDATED/);
  });

  it("stops when main has commits that were never pushed, before running anything of them", async () => {
    machine.isAhead = true;

    await expect(run("--auto")).rejects.toThrow(/main is not the same as origin\/main/);

    expect(machine.ran("pnpm install")).toEqual([]);
    expect(machine.ran(DUMP)).toEqual([]);
  });
});

describe("losing the lock", () => {
  it.each([
    ["the backup", "pnpm install", DUMP],
    ["setup", "docker compose --profile local exec -T db sh -c pg_restore -f", `${PIPELINE} setup`],
    ["place", `${PIPELINE} setup`, `${PIPELINE} place`],
    ["the scan", `${PIPELINE} place`, `${PIPELINE} scan`],
    ["assess", `${PIPELINE} scan`, `${PIPELINE} assess`],
    ["the prices", LISTINGS, `${PIPELINE} housing-cost`],
    ["publishing", "git ls-remote", PUBLISH],
  ])("stops before %s", async (_, lostDuring, next) => {
    machine.before = (line) => {
      if (line.startsWith(lostDuring)) machine.isLockLost = true;
    };

    await expect(run("--auto", "--prices")).rejects.toThrow(/lost its lock/);

    expect(machine.ran(next)).toEqual([]);
    expect(isPublished()).toBe(false);
  });

  it("stops between two lots of assess", async () => {
    machine.lots = [20, 20, 20];
    machine.before = (line) => {
      if (line.startsWith(`${PIPELINE} assess`)) machine.isLockLost = true;
    };

    await expect(run("--auto")).rejects.toThrow(/lost its lock/);

    expect(machine.ran(`${PIPELINE} assess`)).toHaveLength(1);
  });
});

describe("a step that fails", () => {
  it.each([
    ["Bring main", "git pull", DUMP],
    ["Bring main", "pnpm install", DUMP],
    ["Backup", DUMP, `${PIPELINE} setup`],
    ["Set the database up", `${PIPELINE} setup`, `${PIPELINE} scan`],
    ["Locate what an earlier run left", `${PIPELINE} place`, `${PIPELINE} scan`],
    ["Look for new Publications", `${PIPELINE} scan`, `${PIPELINE} assess`],
    ["Read them with the model", `${PIPELINE} assess`, PUBLISH],
    ["Summary", "git ls-remote", PUBLISH],
  ])("stops at %s when %s fails, and does not go on", async (step, command, next) => {
    machine.failing.set(command, "boom");

    await expect(run("--auto")).rejects.toThrow(`Stopped at "${step}"`);

    expect(machine.ran(next)).toEqual([]);
    expect(machine.busy).toBe(false);
  });

  it("fails when publishing fails", async () => {
    machine.failing.set(PUBLISH, "rejected");

    await expect(run("--auto")).rejects.toThrow('Stopped at "Publish"');
  });

  it("stops at the subscription's limit and says when to go on", async () => {
    machine.failing.set(`${PIPELINE} assess`, `${claudeStoppedText("https://example.com/a", LIMIT_TEXT)}\n`);

    await expect(run("--auto")).rejects.toThrow(/reached its limit \(You've hit your session limit · resets 3:45pm\).*when the limit renews/s);
    expect(isPublished()).toBe(false);
  });

  it("does not take another failure of Claude for the limit", async () => {
    machine.failing.set(`${PIPELINE} assess`, `${claudeStoppedText("https://example.com/limit", "Not logged in")}\n`);

    await expect(run("--auto")).rejects.toThrow(/assess failed/);
  });

  it("stops when the month's budget is spent, instead of asking for ever", async () => {
    machine.deferred = 4;

    await expect(run("--auto")).rejects.toThrow(/budget is spent, with 4 Publications left/);
  });

  it("stops when some Publication is still not read though assess finds none", async () => {
    machine.unassessed = 2;

    await expect(run("--auto")).rejects.toThrow(/2 current Publications are still not read/);
  });
});

describe("the feeds", () => {
  it("does not scan nor publish while a geocoder is down", async () => {
    machine.ungeocoded = 3;

    await expect(run("--auto")).rejects.toThrow(/3 Incidents wait for a geocoder that is down/);

    expect(machine.ran(`${PIPELINE} scan`)).toEqual([]);
    expect(isPublished()).toBe(false);
  });

  it("says how many Publications are missing because their page could not be read", async () => {
    machine.pagesNotRead = 4;

    expect(await run("--auto")).toBe(0);

    expect(machine.text()).toContain("4 PUBLICATIONS ARE MISSING");
  });

  it("scans with no model, and repeats the ones that stopped short until they reach the end", async () => {
    const environments: unknown[] = [];
    const { run: command } = machine.deps;
    machine.deps.run = (name, args, options) => {
      if (args.includes("scan")) environments.push(options?.env);
      return command(name, args, options);
    };
    machine.scans = [
      [{ feedUrl: FEED, outcome: "reached_end" }, { feedUrl: WALK, outcome: "stopped_short" }],
      [{ feedUrl: WALK, outcome: "stopped_short" }],
      [{ feedUrl: WALK, outcome: "reached_end" }],
    ];

    await run("--auto");

    expect(machine.ran(`${PIPELINE} scan`)).toEqual([`${PIPELINE} scan`, `${PIPELINE} scan ${WALK}`, `${PIPELINE} scan ${WALK}`]);
    for (const env of environments) expect(env).toEqual({ LLM_FILTER: "", LLM_CLASSIFIER: "", LLM_EXTRACTOR: "", LLM_DEDUPLICATOR: "", ANTHROPIC_API_KEY: "" });
    expect(machine.text()).not.toMatch(/SCANNED/);
  });

  it("gives up on one that never reaches the end, and says so", async () => {
    machine.scans = Array.from({ length: 50 }, () => [{ feedUrl: WALK, outcome: "stopped_short" as const }]);

    expect(await run("--auto")).toBe(0);

    expect(machine.ran(`${PIPELINE} scan`)).toHaveLength(21);
    expect(machine.text()).toContain(`NOT SCANNED TO THE END: ${WALK}`);
  });

  it("goes on when one fails, and says that the date did not move", async () => {
    machine.scans = [[{ feedUrl: FEED, outcome: "failed", error: "HTTP 503 (busy)" }, { feedUrl: WALK, outcome: "reached_end" }]];

    expect(await run("--auto")).toBe(0);

    expect(isPublished()).toBe(true);
    expect(machine.text()).toContain(`COULD NOT BE SCANNED: ${FEED} (HTTP 503 (busy)). The Incidents' date did not move`);
  });
});

describe("when every feed fails", () => {
  beforeEach(() => {
    machine.scans = [[FEED, WALK].map((feedUrl) => ({ feedUrl, outcome: "failed", error: "ENOTFOUND" }))];
  });

  it("does not publish alone", async () => {
    await expect(run("--auto")).rejects.toThrow(/warnings above/);

    expect(machine.text()).toContain("WARNING: No feed could be scanned");
    expect(isPublished()).toBe(false);
  });

  it("publishes if a person says so", async () => {
    machine.answers = ["y"];

    expect(await run("--ask")).toBe(0);

    expect(isPublished()).toBe(true);
  });
});

it("says how many Publications the model could not answer for", async () => {
  machine.unanswered = 2;

  expect(await run("--auto")).toBe(0);

  expect(machine.text()).toContain("2 PUBLICATIONS WERE GIVEN UP: the model could not answer for them, and they are not tried again.");
});

describe("the prices", () => {
  const isAsked = () => machine.ran(LISTINGS).length > 0;

  it.each([
    ["of 15 days ago", "2026-12-16", [], false],
    ["of 16 days ago", "2026-12-15", [], true],
    ["of 16 days ago, told to leave them", "2026-12-15", ["--no-prices"], false],
    ["of today, told to update them", "2026-12-31", ["--prices"], true],
  ])("asks for listings when it should, with prices %s", async (_, readOn, flags, asked) => {
    machine.write(LOCAL_PRICES, pricesOf(50, readOn));
    machine.published![PRICES] = pricesOf(50, readOn);

    await run("--auto", ...flags);

    expect(isAsked()).toBe(asked);
  });

  it("counts prices that are missing or in another format as old", async () => {
    machine.write(LOCAL_PRICES, '{"version":1}');
    await run("--auto");
    expect(isAsked()).toBe(true);

    machine.calls.length = 0;
    rmSync(join(machine.root, LOCAL_PRICES));
    await run("--auto");
    expect(isAsked()).toBe(true);
  });

  it("gives the program one argument, an absolute path that git ignores, and computes the prices from it", async () => {
    let given: string[] = [];
    const { run: command } = machine.deps;
    machine.deps.run = (name, args, options) => {
      if (name === "sh" && args.length > 2) {
        given = args;
        expect(options?.output).toBe("terminal");
      }
      return command(name, args, options);
    };

    await run("--auto", "--prices");

    expect(given.slice(0, 3)).toEqual(["-c", 'read-listings --all "$1"', "sh"]);
    expect(given.slice(3)).toEqual([join(machine.root, ".ignore/refresh/listings.json.partial")]);
    expect(machine.ran(`${PIPELINE} housing-cost`)).toEqual([`${PIPELINE} housing-cost .ignore/refresh/listings.json`]);
    expect(machine.localPrices()).toBe(machine.newPrices);
  });

  it.each<[string, () => void, RegExp]>([
    ["is not configured", () => (machine.deps.listingsCommand = undefined), /LISTINGS_COMMAND is not set/],
    ["fails", () => machine.failing.set(LISTINGS, ""), /LISTINGS_COMMAND failed/],
    ["writes nothing", () => (machine.listings = undefined), /wrote no file/],
    ["writes a file of no use", () => machine.failing.set(`${PIPELINE} housing-cost`, ""), /housing-cost failed/],
  ])("updates the Incidents and keeps the earlier prices when the program %s", async (_, change, message) => {
    change();
    const earlier = machine.localPrices();

    expect(await run("--auto", "--prices")).toBe(0);

    expect(isPublished()).toBe(true);
    expect(machine.localPrices()).toBe(earlier);
    expect(machine.text()).toMatch(/THE PRICES WERE NOT UPDATED/);
    expect(machine.text()).toMatch(message);
  });

  it("keeps the earlier prices when the new ones cannot be published", async () => {
    const earlier = machine.localPrices();
    machine.refusal = () => (machine.localPrices() === earlier ? undefined : "made-up listings");

    expect(await run("--auto", "--prices")).toBe(0);

    expect(machine.localPrices()).toBe(earlier);
    expect(machine.text()).toMatch(/NOT UPDATED: .*made-up listings/);
  });

  it("sets aside earlier prices that can no longer be published, and does not publish without them unasked", async () => {
    machine.refusal = () => "its prices are from 2026-08";
    machine.deps.listingsCommand = undefined;

    await expect(run("--auto")).rejects.toThrow(/warnings above/);

    expect(machine.localPrices()).toBeUndefined();
    expect(existsSync(join(machine.root, ".ignore/refresh/housing-cost-layer-refused.json"))).toBe(true);
    expect(machine.text()).toMatch(/WITHOUT PRICES.*2026-08/);
    expect(isPublished()).toBe(false);
  });

  it("does not ask again for listings that a failed run left ready", async () => {
    machine.failing.set(`${PIPELINE} housing-cost`, "");
    await run("--auto", "--prices");
    utimesSync(join(machine.root, ".ignore/refresh/listings.json"), NOW, NOW);
    machine.failing.clear();
    machine.calls.length = 0;

    await run("--auto", "--prices");

    expect(isAsked()).toBe(false);
    expect(machine.localPrices()).toBe(machine.newPrices);
  });

  it("asks again when those listings are of no use or are old", async () => {
    machine.failing.set(`${PIPELINE} housing-cost`, "");
    await run("--auto", "--prices");
    const listings = join(machine.root, ".ignore/refresh/listings.json");
    utimesSync(listings, NOW, NOW);
    machine.calls.length = 0;
    await run("--auto", "--prices");
    expect(isAsked()).toBe(true);

    const twoDaysAgo = new Date(NOW.getTime() - 48 * 60 * 60_000);
    utimesSync(listings, twoDaysAgo, twoDaysAgo);
    machine.failing.clear();
    machine.calls.length = 0;
    await run("--auto", "--prices");
    expect(isAsked()).toBe(true);
    expect(machine.ran(`${PIPELINE} housing-cost`)).toHaveLength(1);
  });
});

describe("a result that looks wrong", () => {
  it.each([
    [90, 50, true],
    [89, 50, false],
    [100, 45, true],
    [100, 44, false],
  ])("with %i Incidents of 100 and %i Cells with a price of 50, publishes alone: %s", async (incidents, cells, publishes) => {
    machine.incidents = incidents;
    machine.write(LOCAL_PRICES, pricesOf(cells));

    if (publishes) await run("--auto");
    else await expect(run("--auto")).rejects.toThrow(/Nothing was published/);

    expect(isPublished()).toBe(publishes);
  });

  it.each<[string, () => void, string]>([
    ["Incidents", () => (machine.scannedOn = "2026-12-28"), "WARNING: The Incidents are older than the published ones: searched for up to 2026-12-28, not 2026-12-29."],
    ["prices", () => machine.write(LOCAL_PRICES, pricesOf(50, "2026-12-25")), "WARNING: The prices are older than the published ones: read on 2026-12-25, not 2026-12-26."],
  ])("does not publish alone %s older than the published ones", async (_, change, warning) => {
    change();

    await expect(run("--auto")).rejects.toThrow(/warnings above/);

    expect(machine.text()).toContain(warning);
    expect(isPublished()).toBe(false);
  });

  it("does not mind a date that one of the two does not have", async () => {
    machine.published!["data/gran-santa-fe/incidents.json"] = JSON.stringify({ incidents: [] });

    expect(await run("--auto")).toBe(0);
  });

  it("is a warning when a person confirms", async () => {
    machine.incidents = 50;
    machine.answers = ["y"];

    expect(await run("--ask")).toBe(0);

    expect(machine.text()).toContain("WARNING: Over 10 % fewer Incidents than published: 50 instead of 100.");
    expect(isPublished()).toBe(true);
  });

  it("does not mind that the first prices have none to compare with", async () => {
    delete machine.published![PRICES];

    expect(await run("--auto")).toBe(0);
  });

  it("does not publish alone over something it cannot compare with", async () => {
    machine.published!["data/gran-santa-fe/incidents.json"] = "{}";

    await expect(run("--auto")).rejects.toThrow(/warnings above/);
    expect(machine.text()).toMatch(/cannot be compared/);
  });
});

describe("running it again after a failure", () => {
  const backups = () => readdirSync(join(machine.root, ".ignore/backups"));

  it("does not back up again while nothing was written to the database", async () => {
    machine.failing.set(`${PIPELINE} setup`, "boom");
    await expect(run("--auto")).rejects.toThrow();
    await expect(run("--auto")).rejects.toThrow();

    expect(machine.ran(DUMP)).toHaveLength(1);
    expect(backups()).toEqual(["refresh-2026-12-31-100600-x100.dump"]);
  });

  it("backs up again once something was", async () => {
    machine.failing.set(`${PIPELINE} assess`, "boom");
    await expect(run("--auto")).rejects.toThrow();
    machine.failing.clear();

    expect(await run("--auto")).toBe(0);

    expect(machine.ran(DUMP)).toHaveLength(2);
  });
});
