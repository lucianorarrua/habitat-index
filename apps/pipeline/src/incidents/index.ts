export type { Incident, NewIncident } from "./domain/incident.ts";
export type {
  DiscardReason,
  ExtractedIncident,
  IncidentDraft,
  LocationPrecision,
  Provenance,
  PublicationText,
} from "./domain/extraction.ts";
export { applyTaxonomyRules, DISCARD_REASONS, LOCATION_PRECISIONS } from "./domain/extraction.ts";
export { callFailure, isCallFailure, LlmStageError } from "./domain/ports.ts";
export type {
  AssessmentRepository,
  CallFailure,
  Classification,
  ExportTarget,
  ExtractedIncidentRecord,
  Extraction,
  IncidentExtractor,
  IncidentRepository,
  LlmUsage,
  PublicationClassifier,
  PublicationFilter,
  SpendLedger,
  SpendStage,
  StageResult,
  StageSpend,
} from "./domain/ports.ts";
export {
  assessPending,
  assessPublications,
  type AssessmentSummary,
  type AssessOptions,
  type LlmStages,
  MONTHLY_BUDGET_USD,
} from "./application/assess-publications.ts";
export {
  exportIncidents,
  hasIncidents,
  InvalidExport,
  listExtractedIncidents,
  recordIncident,
  UrbanAreaNotLoaded,
} from "./application/use-cases.ts";
export { drizzleIncidentRepository } from "./infrastructure/drizzle-repository.ts";
export { fileExportTarget } from "./infrastructure/file-export-target.ts";
export { drizzleAssessmentRepository } from "./infrastructure/drizzle-assessment-repository.ts";
export { drizzleSpendLedger } from "./infrastructure/drizzle-spend-ledger.ts";
export { keywordFilter } from "./infrastructure/keyword-filter.ts";
export { articleText } from "./infrastructure/html-text.ts";
export {
  classifierFrom,
  DEFAULT_STAGE_SPECS,
  extractorFrom,
  filterFrom,
  llmStagesFromEnv,
  type StageRunner,
} from "./infrastructure/llm/stage-specs.ts";
export { anthropicModels } from "./infrastructure/llm/anthropic.ts";
export { googleModels } from "./infrastructure/llm/google.ts";
export { openAiDecisions } from "./infrastructure/llm/openai-decisions.ts";
export { typeSafeJev } from "./infrastructure/llm/typesafe-jev.ts";
export { fetchLlmTransport, type LlmRequest, type LlmResponse, type LlmTransport } from "./infrastructure/llm/transport.ts";
export { PROMPT_VERSION } from "./infrastructure/llm/prompts.ts";
