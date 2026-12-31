import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { HOUSING_COST_LAYER_SCHEMA_VERSION } from "@habitat/shared";
import { assessmentText } from "../src/assessment-text.ts";
import type { FeedScanReport } from "../src/jobs.ts";
import type { CommandOptions, CommandResult, RefreshDeps } from "../src/refresh/ports.ts";
import { placementText } from "../src/placement-text.ts";
import { scanReportText } from "../src/scan-report-text.ts";

export const NOW = new Date("2026-12-31T13:06:00.000Z");
export const FEED = "https://example.com/feed";
export const WALK = "https://example.com/noticia/{id}--x";
export const PRICES = "data/gran-santa-fe/housing-cost-layer.json";
const INCIDENTS = "data/gran-santa-fe/incidents.json";
const SECURITY = "data/gran-santa-fe/security-layer.json";
const PUBLIC = "apps/web/public";

/** A Cell's index: only its shape matters. */
const cell = (i: number) => i.toString(16).padStart(15, "0");

export const incidentsOf = (count: number, scannedOn = "2026-12-31") => JSON.stringify({ scannedOn, incidents: Array.from({ length: count }, (_, i) => ({ id: `incident-${i}` })) });
const securityOf = (bands: (number | null)[]) => JSON.stringify({ cells: bands.map((band, i) => ({ h3: cell(i), band })) });

/** A Layer as the web reads it, with this many Cells with a price. */
export function pricesOf(count: number, readOn = "2026-12-26"): string {
  const cells = Array.from({ length: count }, (_, i) => ({ h3: cell(i), status: "banded", band: 1, medianUsdPerM2: 1000, listingCount: 5 }));
  const outline = [[[0, 0], [0, 1], [1, 1], [0, 0]]];
  const map = { cells, zones: count > 0 ? [{ band: 1, cells: cells.map(({ h3 }) => h3), outline }] : [] };
  return JSON.stringify({
    version: HOUSING_COST_LAYER_SCHEMA_VERSION, urbanArea: "gran-santa-fe", generatedAt: "2026-12-26T16:00:00.000Z", month: readOn.slice(0, 7), readOn, listingSource: "property_search",
    parameters: { h3Resolution: 9, neighborRingWeights: [0.5], minDwellingsPerKm2: 10, minWeightedListings: 3, minUsdPerM2: 100, maxUsdPerM2: 6000, bandScale: { kind: "quantiles", count: 5 } },
    sources: [], byDwellingType: { all: map, house: map, apartment: map },
  });
}

/**
 * A machine to refresh on, all made up but its files, which are in a temporary folder: a checkout, a database whose
 * content is a number that grows with every write, and what is published. A test changes what it needs before `refresh`.
 */
export function fakeMachine() {
  const root = mkdtempSync(join(tmpdir(), "habitat-refresh-"));
  const calls: string[] = [];
  const said: string[] = [];
  const questions: string[] = [];
  const write = (file: string, content: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  };
  const machine = {
    root, calls, said, questions, write,
    /** Commands that fail, by the start of their line, with what they print on standard error. */
    failing: new Map<string, string>(),
    /** What each scan in turn answers; without more, every feed reaches the end. */
    scans: [] as FeedScanReport[][],
    /** How many Publications each `assess` in turn reads; without more, none. */
    lots: [] as number[],
    deferred: 0,
    unassessed: 0,
    pagesNotRead: 0,
    /** Incidents that wait for a geocoder that is down. */
    ungeocoded: 0,
    branch: "main",
    changes: "",
    isWorktree: false,
    head: "a1",
    remoteHead: "a1",
    /** Commits of main that were never pushed. */
    isAhead: false,
    scannedOn: "2026-12-31",
    /** Publications the model could not answer for, in the first `assess`. */
    unanswered: 0,
    isProgramThere: true,
    /** Runs before each command, and may change the machine. */
    before: (() => {}) as (line: string) => void,
    isLockLost: false,
    transaction: 100,
    incidents: 100,
    /** What `check-data` says of the prices; it is asked again each time. */
    refusal: (): string | undefined => undefined,
    /** What the program in LISTINGS_COMMAND writes, or `undefined` when it writes nothing. */
    listings: "[]" as string | undefined,
    newPrices: pricesOf(50, "2026-12-31"),
    published: { [INCIDENTS]: incidentsOf(100, "2026-12-29"), [SECURITY]: securityOf([1, 2, null]), [PRICES]: pricesOf(50) } as Record<string, string> | undefined,
    busy: false,
    answers: [] as (string | undefined)[],
    localPrices: () => (existsSync(join(root, PUBLIC, PRICES)) ? readFileSync(join(root, PUBLIC, PRICES), "utf8") : undefined),
    text: () => said.join("\n"),
    /** The commands that ran, by the start of their line. */
    ran: (start: string) => calls.filter((call) => call.startsWith(start)),
  };
  write(join(PUBLIC, PRICES), pricesOf(50));

  const exportMap = () => {
    write(join(PUBLIC, INCIDENTS), incidentsOf(machine.incidents, machine.scannedOn));
    write(join(PUBLIC, SECURITY), securityOf([1, 3, 2]));
  };

  const placed = () => placementText({ geocoding: { placed: 1, unresolved: 0, dismissed: 0, deferred: machine.ungeocoded }, deduplication: { compared: 1, merged: 0, possibleDuplicates: 0 } });

  function answer(line: string, { stdin, stdout }: CommandOptions): string | undefined {
    const pipeline = /^pnpm -F @habitat\/pipeline pipeline (\S+) ?(.*)$/.exec(line);
    if (pipeline) {
      const [, name, argument = ""] = pipeline;
      if (name === "setup") {
        machine.transaction++;
        exportMap();
      } else if (name === "scan") {
        machine.transaction++;
        return `Ran 3 jobs, 0 failed.\n${scanReportText(machine.scans.shift() ?? (argument ? [argument] : [FEED, WALK]).map((feedUrl) => ({ feedUrl, outcome: "reached_end" })))}`;
      } else if (name === "assess") {
        const failed = machine.unanswered;
        machine.unanswered = 0;
        const count = machine.lots.shift() ?? failed;
        exportMap();
        return `${assessmentText({ assessed: Array.from({ length: count }, (_, i) => (i < failed ? { url: `${i}`, outcome: "failed", failure: "refused" } : { url: `${i}`, outcome: "filtered_out" })), deferred: Array(machine.deferred).fill("url") })}\n${placed()}`;
      } else if (name === "place") {
        return placed();
      } else if (name === "housing-cost") {
        write(join(PUBLIC, PRICES), machine.newPrices);
      }
      return "";
    }
    if (line.includes("psql")) return "db-1\n";
    if (line.includes("pg_dump")) writeFileSync(stdout!, "whole");
    if (line.includes("pg_restore --list")) return readFileSync(stdin!, "utf8") ? "1; 0 1 TABLE DATA public incident habitat" : "";
    if (line === "git pull --ff-only" && !machine.isAhead) machine.head = machine.remoteHead;
    if (line === "git rev-parse refs/remotes/origin/main") return machine.isAhead ? "a0" : machine.remoteHead;
    if (line.startsWith("git rev-parse --absolute-git-dir")) return machine.isWorktree ? "/repo/.git/worktrees/x" : "/repo/.git";
    if (line.includes("--git-common-dir")) return "/repo/.git";
    if (line.includes("--abbrev-ref")) return machine.branch;
    if (line.startsWith("git status")) return machine.changes;
    if (line === "git rev-parse HEAD") return machine.head;
    if (line === "git rev-parse FETCH_HEAD") return "f1";
    if (line.startsWith("git ls-remote")) return machine.published ? "f1\trefs/heads/gh-pages" : "";
    if (line.startsWith("git ls-tree")) return Object.keys(machine.published ?? {}).join("\n");
    if (line.startsWith("git show f1:")) return machine.published![line.slice("git show f1:".length)];
    return "";
  }

  const deps: RefreshDeps = {
    root,
    async run(command, args, options = {}): Promise<CommandResult> {
      const line = [command, ...args].join(" ").replaceAll(`${root}/`, "");
      machine.before(line);
      calls.push(line);
      if (line.includes("command -v")) return { code: machine.isProgramThere ? 0 : 1, output: "", errors: "" };
      for (const [start, errors] of machine.failing) if (line.startsWith(start)) return { code: 1, output: "", errors };
      if (line.includes("check-data")) {
        const refusal = machine.localPrices() && machine.refusal();
        return refusal ? { code: 1, output: "", errors: `apps/web/public/${PRICES} cannot be published, so nothing was: ${refusal}` } : { code: 0, output: "", errors: "" };
      }
      if (command === "sh" && machine.listings !== undefined) writeFileSync(args[3]!, machine.listings);
      return { code: 0, output: answer(line, options) ?? "", errors: "" };
    },
    now: () => NOW,
    say: (text) => said.push(text),
    interactive: true,
    async ask(question) {
      questions.push(question);
      return machine.answers.shift();
    },
    freeBytes: async () => 100e9,
    listingsCommand: "read-listings --all",
    models: () => ["keyword", "a-classifier", "an-extractor", "a-judge"],
    database: {
      async exclusively(work) {
        if (machine.busy) throw new Error("is already running");
        machine.busy = true;
        try {
          return await work();
        } finally {
          machine.busy = false;
        }
      },
      async checkLock() {
        if (machine.isLockLost) throw new Error("This run lost its lock");
      },
      identity: async () => "db-1",
      nextTransaction: async () => String(machine.transaction),
      sizeBytes: async () => 8e9,
      pendingReview: async () => 7,
      unassessed: async () => machine.unassessed,
      pagesNotRead: async () => machine.pagesNotRead,
    },
  };
  return Object.assign(machine, { deps });
}
