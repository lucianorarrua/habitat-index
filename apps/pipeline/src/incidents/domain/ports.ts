import type { IncidentExport } from "@habitat/shared";
import type { DiscardReason, ExtractedIncident, IncidentDraft, Provenance, PublicationText } from "./extraction.ts";
import type { Incident, NewIncident } from "./incident.ts";

export interface IncidentRepository {
  record(incident: NewIncident): Promise<Incident>;
  /**
   * Incidents whose location falls inside the urban area's polygon, or `undefined` when no urban
   * area with that slug is loaded (so an unknown slug is never mistaken for an empty one).
   */
  withinUrbanArea(slug: string): Promise<Incident[] | undefined>;
  hasAny(): Promise<boolean>;
  /** Every Incident the LLM stages extracted, with its provenance and the Publications that support it. */
  extracted(): Promise<ExtractedIncidentRecord[]>;
}

export type ExtractedIncidentRecord = ExtractedIncident & { id: string; provenance: Provenance; publicationUrls: string[] };

/** Where each urban area's static Incidents file ends up. */
export interface ExportTarget {
  writeIncidents(slug: string, content: IncidentExport): Promise<void>;
}

/** Tokens a model call used and what it cost. */
export type LlmUsage = { model: string; inputTokens: number; outputTokens: number; costUsd: number };

/** The stage of the pipeline that spent on a model. */
export type SpendStage = "filter" | "classify" | "extract";

/**
 * The cheap check that runs before any LLM stage and must not lose Incidents. `usage` lists what the
 * calls behind the answers cost, empty for a free filter. Answers come in the order of the input.
 */
export interface PublicationFilter {
  /** Name and version, recorded in each Incident's provenance. */
  readonly name: string;
  filter(publications: PublicationText[]): Promise<FilterResult>;
}

export type FilterResult = { answers: { passes: boolean }[]; usage: LlmUsage[] };

export type Classification = { reportsIncident: true } | { reportsIncident: false; discardReason: DiscardReason };

/** Decides whether a Publication reports at least one concrete crime, or why not. */
export interface PublicationClassifier {
  readonly name: string;
  classify(publications: PublicationText[]): Promise<{ answers: Classification[]; usage: LlmUsage[] }>;
}

export type Extraction = { incidents: IncidentDraft[]; discardReason: DiscardReason | null };

/** Lists the Incidents a Publication supports. */
export interface IncidentExtractor {
  readonly name: string;
  readonly promptVersion: string;
  extract(publications: PublicationText[]): Promise<{ answers: Extraction[]; usage: LlmUsage[] }>;
}

/** Where the spend on models is recorded, per stage. */
export interface SpendLedger {
  record(stage: SpendStage, usage: LlmUsage[], at: Date): Promise<void>;
  /** USD spent since the start of the calendar month (UTC) that `now` falls in. */
  spentInMonth(now: Date): Promise<number>;
  /** Totals per stage and model, over all time. */
  byStage(): Promise<StageSpend[]>;
}

export type StageSpend = { stage: SpendStage; model: string; calls: number; inputTokens: number; outputTokens: number; costUsd: number };

/** How a Publication's assessment ended. */
export type Assessment =
  | { outcome: "filtered_out"; provenance: Provenance }
  | { outcome: "discarded"; discardReason: DiscardReason; provenance: Provenance }
  | { outcome: "extracted"; incidents: ExtractedIncident[]; provenance: Provenance };

/** The Publications still waiting for the LLM stages and what came out of them. */
export interface AssessmentRepository {
  /** The given Publications that exist and have not been assessed yet, as plain text. */
  unassessed(urls: string[]): Promise<PublicationText[]>;
  /** Up to `limit` Publications not assessed yet, oldest first. */
  pending(limit: number): Promise<PublicationText[]>;
  /** Stores the outcome and the Incidents it produced, each linked to the Publication, at once. */
  save(url: string, assessment: Assessment): Promise<void>;
}
