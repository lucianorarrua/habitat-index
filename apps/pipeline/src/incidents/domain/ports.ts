import type { CrimeType, IncidentExport, Point } from "@habitat/shared";
import type { DiscardReason, ExtractedIncident, IncidentDraft, LocationPrecision, Provenance, PublicationText } from "./extraction.ts";
import type { ExportableIncident } from "./incident.ts";
import type { DedupIncident, DuplicateQuestion, DuplicateVerdict, GeocodedPlace, Merged, Placement, PlaceQuery, RecallQuestion } from "./placement.ts";

export interface IncidentRepository {
  /**
   * The confirmed Incidents whose location falls inside the urban area's polygon, with the Publications
   * that support them, or `undefined` when no urban area with that slug is loaded (so an unknown slug is
   * never mistaken for an empty one).
   */
  exportable(slug: string): Promise<ExportableIncident[] | undefined>;
  /** Every Incident the LLM stages extracted, with its provenance, its place and the Publications that support it. */
  extracted(): Promise<ExtractedIncidentRecord[]>;
}

export type ExtractedIncidentRecord = ExtractedIncident & {
  id: string;
  provenance: Provenance;
  publicationUrls: string[];
  location: Point | null;
  geocodedPrecision: LocationPrecision | null;
  urbanArea: string | null;
  possibleDuplicateOf: string | null;
};

/** Something that stops every geocoder alike, such as the database they keep their answers in: the run fails, and no other geocoder is tried. */
export class GeocodingHalt extends Error {}

/** Finds where a place is. Each geocoder answers `null` for a place it cannot resolve, so the next one is tried. */
export interface Geocoder {
  /** Recorded in the provenance of each Incident it places. */
  readonly name: string;
  locate(query: PlaceQuery): Promise<GeocodedPlace | null>;
}

/** An Incident waiting for the geocoding stage. */
export type IncidentToGeocode = Pick<DedupIncident, "id" | "status" | "reviewReason" | "dismissalReason"> & { query: PlaceQuery };

/** The Incidents the geocoding and deduplication stages work on. No candidate is one a reviewer told apart from the Incident. */
export interface PlacementRepository {
  /** The Incident, if it exists. Within `decide` or `rehearse`, nobody else can change it from then on until that ends. */
  find(id: string): Promise<DedupIncident | undefined>;
  /**
   * Up to `limit` Incidents not geocoded yet: those never tried first, in the order they were reported,
   * then those deferred, the longest ago first.
   */
  ungeocoded(limit: number): Promise<IncidentToGeocode[]>;
  /** The slug of a loaded urban area whose polygon contains the point, or `null` when none does. */
  urbanAreaAt(point: Point): Promise<string | null>;
  /** Stores where the Incident stands and which geocoder placed it (`null` when none could). */
  place(id: string, placement: Placement, geocoder: string | null): Promise<void>;
  /** Records that geocoding the Incident was tried and left for a later run, so it goes behind those never tried. */
  deferGeocoding(id: string): Promise<void>;
  /** Up to `limit` geocoded Incidents not compared with the others yet, in the order they were reported. */
  undeduplicated(limit: number): Promise<DedupIncident[]>;
  /**
   * Already compared Incidents of the same type within `radiusMeters` and `windowDays` of `incident`,
   * nearest first, leaving out those that share a Publication with it: one Publication does not report the
   * same Incident twice, but for one attack told by its victims (see `candidatesOfOneNote`).
   */
  candidates(incident: DedupIncident, radiusMeters: number, windowDays: number): Promise<{ incident: DedupIncident; distanceMeters: number }[]>;
  /**
   * Already compared, confirmed Incidents with a place, of any of `types` and within `windowDays` of `incident`,
   * however far, nearest first, leaving out those that share a Publication with it.
   */
  placedCandidates(incident: DedupIncident, types: CrimeType[], windowDays: number): Promise<{ incident: DedupIncident; distanceMeters: number }[]>;
  /** The same, but only those that share a Publication with it. */
  candidatesOfOneNote(incident: DedupIncident, types: CrimeType[], windowDays: number): Promise<{ incident: DedupIncident; distanceMeters: number }[]>;
  /**
   * Already compared Incidents pending review with no place, of any of `types` and within `windowDays` of
   * `incident`, the closest in date first, leaving out those with an open doubt about duplicates and those
   * that share a Publication with it.
   */
  unlocatedCandidates(incident: DedupIncident, types: CrimeType[], windowDays: number): Promise<DedupIncident[]>;
  /**
   * Folds `incomingId` into `targetId`: the target takes its Publications and the merged fields, and the incoming one
   * is deleted. Any other that might duplicate the incoming one points to the target. The target is from then on
   * distinct from whatever a reviewer told either of them apart from. With `waiting`, the same
   * transaction leaves the target waiting to be compared.
   */
  merge(incomingId: string, targetId: string, merged: Merged, options?: { waiting?: boolean }): Promise<void>;
  /** Keeps both Incidents apart but pending review, each pointing to the other as a possible duplicate. */
  markPossibleDuplicates(a: DedupIncident, b: DedupIncident): Promise<void>;
  /**
   * Already compared Incidents with a place, confirmed or pending, of any of `types` and within `windowDays` of
   * `incident`, the closest in date first, leaving out those that share a Publication with it. It is for an `incident` with no place, so no distance is known.
   */
  locatedCandidates(incident: DedupIncident, types: CrimeType[], windowDays: number): Promise<DedupIncident[]>;
  /**
   * Already compared Incidents of the same type that are not dismissed and may be the same crime as `incident` by date
   * alone when either date is unknown: one with an unknown date happened at least `undatedPastDays` before the day it
   * carries, its Publication's. Two unknown dates may always be the same. Nearest first, those with no known distance (either has no place) last, then the closest in date. It leaves out
   * those with an unknown date and an open doubt about duplicates, and those that share a Publication with it.
   */
  recallCandidates(incident: DedupIncident, undatedPastDays: number): Promise<{ incident: DedupIncident; distanceMeters: number | null }[]>;
  /**
   * What the duplicate judge reads of the Incident's note to compare it with `otherId` (see `excerptOf` in the domain): of the first one published when it has several,
   * since later ones follow up on it or only mention it, and one that the other does not share when there is any. `null` when it has none with text.
   */
  noteExcerpt(id: string, otherId: string): Promise<string | null>;
  /** Marks the Incident compared, so it becomes a candidate for the ones that come after it. */
  markDeduplicated(id: string): Promise<void>;
}

/** An Incident already processed, to be located and compared again. */
export type ReprocessedIncident = DedupIncident & {
  query: PlaceQuery;
  /** Whether a reviewer decided on it. */
  reviewed: boolean;
};

/** The Incidents already located and compared, to do both again with other rules. */
export interface ReprocessRepository extends PlacementRepository {
  /**
   * Every geocoded and compared Incident that is not dismissed. Within `rehearse`, nobody else can change them from
   * then on until it ends.
   */
  processed(): Promise<ReprocessedIncident[]>;
  /** Leaves the Incident standing so, with no possible duplicate. */
  reopen(id: string, standing: Pick<Placement, "status" | "reviewReason" | "dismissalReason">): Promise<void>;
  /** Leaves every Incident that is not dismissed to be compared again. */
  restartDeduplication(): Promise<void>;
  /** Runs `work` as a whole, which nobody else sees until it ends: stored when `keep`, undone otherwise or when it fails. */
  rehearse<T>(keep: boolean, work: (repo: ReprocessRepository) => Promise<T>): Promise<T>;
}

/** Decides, for two candidates that are not surely one Incident, whether they are; `unsure` keeps them apart. */
export interface PairJudge<Question> {
  readonly name: string;
  readonly maxCostUsd: CostBound<Question>;
  readonly alreadyPaid?: AlreadyPaid<Question>;
  judge(questions: Question[], record?: RecordSpend): Promise<StageResult<{ verdict: DuplicateVerdict }>>;
}

/**
 * The judge of every comparison, and the same model with two prompts that also read the notes: `recall`, for the search that looks
 * for a crime of unknown date whatever the dates, and `doubts`, for the pairs the first one left in doubt and those that one note tells.
 * Only there: reading them everywhere merged two robberies of one place, days apart, that both notes told, and that the first one
 * tells apart (see docs/deduplication-calibration.md). Each has its own name, and so its own measure and remembered verdicts.
 */
export interface DuplicateJudge extends PairJudge<DuplicateQuestion> {
  readonly recall: PairJudge<RecallQuestion>;
  readonly doubts: PairJudge<RecallQuestion>;
}

/** A pending Incident as a reviewer sees it. */
export type PendingIncident = ExtractedIncidentRecord;

/** The Incidents waiting for a reviewer, and the decisions a reviewer takes. */
export interface ReviewRepository {
  pending(): Promise<PendingIncident[]>;
  /** Runs `work`, one reviewer's decision, as a whole: stored when it ends, undone when it fails. */
  decide<T>(work: (repo: ReviewRepository & PlacementRepository) => Promise<T>): Promise<T>;
  /** Records that a reviewer told the two Incidents apart, so they are never compared again. */
  markDistinct(id: string, otherId: string): Promise<void>;
  /** Records that a reviewer decided on the Incident. */
  markReviewed(id: string): Promise<void>;
  /** Sets where the Incident stands, clearing its possible duplicate when it is no longer pending. */
  settle(id: string, standing: Pick<Placement, "status" | "reviewReason" | "dismissalReason">): Promise<void>;
  /** Drops the Incident's pointer to a possible duplicate, leaving where it stands as it is. */
  forgetPossibleDuplicate(id: string): Promise<void>;
  /**
   * Places the Incident where the reviewer says, recording `geocoder` (the reviewer) as what placed it, and
   * leaves it to be compared with the others again.
   */
  relocate(id: string, placement: Placement, geocoder: string): Promise<void>;
}

/** Where each urban area's static Incidents file ends up. */
export interface ExportTarget {
  writeIncidents(slug: string, content: IncidentExport): Promise<void>;
}

/** Tokens a model call used and what it cost. */
export type LlmUsage = { model: string; inputTokens: number; outputTokens: number; costUsd: number };

/** Records what one call cost. Until it resolves the cost is not safe, and if it rejects no more calls may be made. */
export type RecordSpend = (usage: LlmUsage) => Promise<void>;

/** The stage of the pipeline that spent on a model. */
export type SpendStage = "filter" | "classify" | "extract" | "deduplicate";

/**
 * A Publication the model could not give a usable answer for (a refusal, a truncated answer, a request
 * the API rejects as invalid): retrying will not help.
 */
export type CallFailure = { kind: "failed"; reason: string };

export const callFailure = (reason: string): CallFailure => ({ kind: "failed", reason });

/** Tells a stage's failure for a Publication from its answer. */
export const isCallFailure = (answer: object): answer is CallFailure =>
  "kind" in answer && answer.kind === "failed" && "reason" in answer && typeof answer.reason === "string";

/**
 * What a stage answered, in the order of its input, and what its calls cost: `usage` covers the calls whose
 * answer was a failure too, but not those whose cost is already recorded. A stage given a `record` hands it the
 * cost of each direct call as soon as it answers, and a batch's is recorded by its journal.
 */
export type StageResult<A> = { answers: (A | CallFailure)[]; usage: LlmUsage[] };

/**
 * A stage call that could not finish (the provider is down, the key is wrong): the run fails and is
 * retried, but `usage` holds what the calls made before it cost and nobody recorded yet, so the budget still
 * sees them.
 */
export class LlmStageError extends Error {
  readonly usage: LlmUsage[];

  constructor(message: string, usage: LlmUsage[], options?: ErrorOptions) {
    super(message, options);
    this.usage = usage;
  }
}

/** The most one call of a stage can cost, in USD, so a budget that must not be exceeded can tell what still fits. */
export type CostBound<T> = (item: T) => number;

/**
 * Which of the items an earlier, interrupted run already paid a call for: asking again only reads the answer,
 * so they need no budget. Only an adapter that remembers its calls has it.
 */
export type AlreadyPaid<T> = (items: T[]) => Promise<boolean[]>;

/**
 * The most Publications to take through the stages at a time, for a provider that may stop answering at any
 * call: what a lot settled is saved before the next one starts, so that loses only the lot under way.
 */
export type MaxLotSize = number;

/** The batches of calls sent to a provider, which go on, and are charged, after the run that sent them dies. */
export interface SentBatches {
  /** Waits for each batch whose cost is not recorded yet and records it. Fails if one was never confirmed. */
  settleOpen(): Promise<void>;
  /** Settles the batch never confirmed as the operator found it: created as `batchId`, or never created (`null`). */
  resolve(batchId: string | null): Promise<void>;
}

/** The cheap check that runs before any LLM stage and must not lose Incidents; a free filter reports no usage. */
export interface PublicationFilter {
  /**
   * Adapter and version, recorded in each Incident's provenance: `<adapter>@<prompt version>` for a
   * stage that prompts a model (`anthropic/claude-haiku-5-5@extract-v1`), the same for all three stages.
   */
  readonly name: string;
  readonly maxCostUsd: CostBound<PublicationText>;
  readonly alreadyPaid?: AlreadyPaid<PublicationText>;
  filter(publications: PublicationText[], record?: RecordSpend): Promise<StageResult<{ passes: boolean }>>;
}

export type Classification = { reportsIncident: true } | { reportsIncident: false; discardReason: DiscardReason };

/** Decides whether a Publication reports at least one concrete crime, or why not. */
export interface PublicationClassifier {
  readonly name: string;
  readonly maxCostUsd: CostBound<PublicationText>;
  readonly alreadyPaid?: AlreadyPaid<PublicationText>;
  readonly maxLotSize?: MaxLotSize;
  classify(publications: PublicationText[], record?: RecordSpend): Promise<StageResult<Classification>>;
}

export type Extraction = { incidents: IncidentDraft[]; discardReason: DiscardReason | null };

/** Lists the Incidents a Publication supports. */
export interface IncidentExtractor {
  readonly name: string;
  readonly maxCostUsd: CostBound<PublicationText>;
  readonly alreadyPaid?: AlreadyPaid<PublicationText>;
  readonly maxLotSize?: MaxLotSize;
  extract(publications: PublicationText[], record?: RecordSpend): Promise<StageResult<Extraction>>;
}

/** What a spend counts against: the monthly ceiling, or the historical backfill's one-off budget. */
export type BudgetName = "monthly" | "backfill";

/**
 * How far the historical backfill got with a Source. The first counts are Publications: `waiting` to be
 * assessed, `discarded` for reporting no Incident (by the filter, the classifier or the taxonomy) and `failed`
 * because the model gave no usable answer. `undated` ones are apart from them: a feed that reaches the history
 * listed them and nothing says when they were published, so no model sees them. The rest are the Incidents they support, by status: one that
 * several Sources report counts for each of them, and once in the total.
 */
export type HistoryCounts = {
  source: string;
  publications: number;
  waiting: number;
  discarded: number;
  failed: number;
  undated: number;
  confirmed: number;
  pending: number;
  dismissed: number;
};

/** Where the spend on models is recorded, per stage and budget. */
export interface SpendLedger {
  record(stage: SpendStage, usage: LlmUsage[], at: Date, budget: BudgetName): Promise<void>;
  /** USD of the monthly budget spent since the start of the calendar month that `now` falls in, in the project's time zone. */
  spentInMonth(now: Date): Promise<number>;
  /** USD of the backfill's budget spent over all time. */
  spentOnBackfill(): Promise<number>;
  /** Totals per budget, stage and model, over all time. */
  byStage(): Promise<StageSpend[]>;
}

export type StageSpend = { budget: BudgetName; stage: SpendStage; model: string; calls: number; inputTokens: number; outputTokens: number; costUsd: number };

/** How a Publication's assessment ended. */
export type Assessment =
  | { outcome: "filtered_out"; provenance: Provenance }
  | { outcome: "discarded"; discardReason: DiscardReason; provenance: Provenance }
  | { outcome: "extracted"; incidents: ExtractedIncident[]; provenance: Provenance }
  | { outcome: "failed"; failure: string; provenance: Provenance };

/** The stretch of history the backfill covers, as ISO 8601 times: `since` is included, `until` is not. */
export type HistoryWindow = { since: string; until: string };

/** The Publications still waiting for the LLM stages and what came out of them. */
export interface AssessmentRepository {
  /** The given Publications that exist and have not been assessed yet, as plain text. */
  unassessed(urls: string[]): Promise<PublicationText[]>;
  /**
   * Up to `limit` Publications not assessed yet, oldest first, leaving out the URLs in `excluding` and,
   * when `from` is given, those not current (see `isCurrent`).
   */
  pending(limit: number, excluding?: ReadonlySet<string>, from?: string): Promise<PublicationText[]>;
  /** How many Publications are not assessed yet; when `from` is given, only the current ones (see `isCurrent`). */
  countPending(from?: string): Promise<number>;
  /**
   * Whether the Publication was published from `from` on, so it is not the backfill's. One with no date is
   * current when a daily feed listed it, since it was just published as far as anyone knows, but not when a
   * feed that reaches the history did: it may be from any time.
   */
  isCurrent(url: string, from: string): Promise<boolean>;
  /** The URLs of up to `limit` Publications of the window not assessed yet, newest first. */
  pendingHistory(window: HistoryWindow, limit: number): Promise<string[]>;
  countPendingHistory(window: HistoryWindow): Promise<number>;
  /** What came out of the window's Publications: one row per Source, by its slug, and their total. */
  summarizeHistory(window: HistoryWindow): Promise<{ sources: HistoryCounts[]; total: HistoryCounts }>;
  /** Stores the outcome and the Incidents it produced, each linked to the Publication, at once. */
  save(url: string, assessment: Assessment): Promise<void>;
}
