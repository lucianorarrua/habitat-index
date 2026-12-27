import { parseArgs } from "node:util";
import { UsageError } from "./cli-errors.ts";
import { BACKFILL_BUDGET_USD, MAX_BACKFILL_BUDGET_USD } from "./incidents/index.ts";

/** The backfill's budget as the operator sets it, or the default when it is not set; anything unclear is refused. */
export function backfillBudgetFrom(setting: string | undefined): number {
  if (!setting) return BACKFILL_BUDGET_USD;
  const usd = Number(setting);
  if (!(usd > 0 && usd <= MAX_BACKFILL_BUDGET_USD)) {
    throw new UsageError(`BACKFILL_BUDGET_USD="${setting}" must be a number of USD above 0 and up to ${MAX_BACKFILL_BUDGET_USD}.`);
  }
  return usd;
}

/** The Photon that geocodes: the public one, unless the operator set another. */
export type PhotonServer = {
  baseUrl: string;
  /** Whether it runs on this machine: any other is somebody else's, and is asked slowly. */
  isLocal: boolean;
};

const PUBLIC_PHOTON = "https://photon.komoot.io";
const THIS_MACHINE = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Reads `PHOTON_URL`; anything unclear is refused, since the pipeline would take a wrong address for a Photon that is down. */
export function photonServerFrom(setting: string | undefined): PhotonServer {
  const address = setting || PUBLIC_PHOTON;
  const url = URL.parse(address);
  if (!url || !["http:", "https:"].includes(url.protocol) || /[?#]/.test(address)) {
    throw new UsageError(`PHOTON_URL="${setting}" must be the address of a Photon server, such as http://127.0.0.1:2322, or empty to use the public one.`);
  }
  return { baseUrl: url.href.replace(/\/+$/, ""), isLocal: THIS_MACHINE.has(url.hostname) };
}

/** What the operator asked of `backfill`: a run, over all the history or part of it, or one of its other actions. */
export type BackfillRequest =
  | { action: "run"; since?: string; limit?: number }
  | { action: "summary" }
  | { action: "batch"; batchId: string | null };

const BACKFILL_USAGE = "Usage: backfill [<from YYYY-MM-DD>] [max <Publications>] | summary | batch <id | none>";

/** Midnight of the day in Santa Fe, which is always at UTC-3, or `undefined` when there is no such day. */
function startOfDay(day: string): string | undefined {
  const utc = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== day) return undefined;
  return new Date(`${day}T00:00:00-03:00`).toISOString();
}

/** Reads the arguments of `backfill`, whose history ends at `until`. Anything unclear is refused, since a run spends. */
export function backfillRequestFrom(args: string[], until: string): BackfillRequest {
  const [first, second] = args;
  if (first === "summary" && args.length === 1) return { action: "summary" };
  if (first === "batch" && second && args.length === 2) return { action: "batch", batchId: second === "none" ? null : second };

  const rest = [...args];
  const request: BackfillRequest = { action: "run" };
  if (rest[0] && /^\d{4}-\d{2}-\d{2}$/.test(rest[0])) {
    const since = startOfDay(rest.shift()!);
    if (!since) throw new UsageError(`There is no day ${first}. ${BACKFILL_USAGE}`);
    if (Date.parse(since) >= Date.parse(until)) throw new UsageError(`From ${first} on, Publications are current: process them with assess.`);
    request.since = since;
  }
  if (rest[0] === "max" && /^[1-9]\d*$/.test(rest[1] ?? "")) request.limit = Number(rest.splice(0, 2)[1]);
  if (rest.length > 0) throw new UsageError(BACKFILL_USAGE);
  return request;
}

/** What the operator asked of `analyze`: how far to spread the Incidents known only by neighborhood, and where to write the report. */
export type AnalysisRequest = { radiusMeters?: number; out?: string };

const ANALYSIS_USAGE = "Usage: analyze [--radius <meters>] [--out <report.json>]";

export function analysisRequestFrom(args: string[]): AnalysisRequest {
  let values: { radius?: string; out?: string };
  try {
    ({ values } = parseArgs({ args, options: { radius: { type: "string" }, out: { type: "string" } } }));
  } catch (error) {
    throw new UsageError(ANALYSIS_USAGE, { cause: error });
  }
  const { radius, out } = values;
  const radiusMeters = radius === undefined ? undefined : Number(radius);
  if (out === "" || (radiusMeters !== undefined && !(radiusMeters > 0 && Number.isFinite(radiusMeters)))) throw new UsageError(ANALYSIS_USAGE);
  return { radiusMeters, out };
}

/** What the operator asked of `check-sources`: whether to check every month of the history too, and one Source instead of all. */
export type CheckRequest = { history: boolean; source?: string };

/** Reads the arguments of `check-sources`; `sources` are the configured slugs. */
export function checkRequestFrom(args: string[], sources: string[]): CheckRequest {
  const usage = `Usage: check-sources [--history] [--source ${sources.join(" | ")}]`;
  let values: { history?: boolean; source?: string };
  try {
    ({ values } = parseArgs({ args, options: { history: { type: "boolean" }, source: { type: "string" } } }));
  } catch (error) {
    throw new UsageError(usage, { cause: error });
  }
  if (values.source !== undefined && !sources.includes(values.source)) throw new UsageError(`No Source "${values.source}" is configured. ${usage}`);
  return { history: values.history ?? false, source: values.source };
}
