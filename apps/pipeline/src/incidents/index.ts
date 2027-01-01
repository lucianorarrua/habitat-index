export type { ExportableIncident, SupportingPublication } from "./domain/incident.ts";
export type {
  DedupIncident,
  DuplicateQuestion,
  DuplicateVerdict,
  GeocodedPlace,
  PlaceQuery,
  RecalledIncident,
  RecallQuestion,
} from "./domain/placement.ts";
export { DEDUP_RADIUS_METERS, DEDUP_WINDOW_DAYS, EXCERPT_CHARS, excerptOf, isSureDuplicate, mayBeSameCrime, mayBeSameUnlocated, mayShareLocality, SURE_DUPLICATE_METERS, UNLOCATED_CANDIDATES } from "./domain/placement.ts";
export { isMeasuredJudge, MEASURED_JUDGES, unmeasuredJudgeWarning } from "./domain/measured-judges.ts";
export { type City, sameTown } from "./domain/locality.ts";
export type {
  DismissalReason,
  IncidentStatus,
  ReviewReason,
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
  DuplicateJudge,
  Geocoder,
  PendingIncident,
  ExportTarget,
  ExtractedIncidentRecord,
  HistoryCounts,
  HistoryWindow,
  Extraction,
  IncidentExtractor,
  IncidentRepository,
  PairJudge,
  LlmUsage,
  PublicationClassifier,
  PublicationFilter,
  RecordSpend,
  SpendLedger,
  SpendStage,
  StageResult,
  StageSpend,
} from "./domain/ports.ts";
export {
  assessPending,
  assessPublications,
  type AssessmentSummary,
  type LlmStages,
} from "./application/assess-publications.ts";
export { assessHistory, backfillSpendBetween, type HistoryAssessment, type HistorySummary, summarizeHistory } from "./application/backfill.ts";
export {
  BACKFILL_BUDGET_USD,
  backfillBudget,
  judgeReserve,
  MAX_BACKFILL_BUDGET_USD,
  MONTHLY_BUDGET_USD,
  monthlyBudget,
} from "./application/budget.ts";
export { collectIncidents, exportIncidents, InvalidExport, listExtractedIncidents, UrbanAreaNotLoaded } from "./application/use-cases.ts";
export {
  deduplicateIncidents,
  type DeduplicationSummary,
  geocodeIncidents,
  type GeocodingSummary,
  locateWith,
  settledNone,
} from "./application/place-incidents.ts";
export { IncidentMergedIntoItself, IncidentNotFound, IncidentWithoutDate, IncidentWithoutLocation, pendingIncidents, type Resolution, resolveIncident } from "./application/review.ts";
export { GEOCODER_FAILURES_LIMIT, IncidentsWaiting, type IncidentSummary, ReprocessBudgetSpent, ReprocessInterrupted, reprocessIncidents, type ReprocessReport } from "./application/reprocess.ts";
export { drizzleIncidentRepository } from "./infrastructure/drizzle-repository.ts";
export { drizzlePlacementRepository } from "./infrastructure/drizzle-placement-repository.ts";
export { rememberingJudge } from "./infrastructure/remembering-judge.ts";
export { georefFound, georefGeocoder } from "./infrastructure/geocoding/georef.ts";
export { georefStreetGeocoder } from "./infrastructure/geocoding/georef-streets.ts";
export { georefTownGeocoder } from "./infrastructure/geocoding/georef-towns.ts";
export { cornerGeocoder, landmarkGeocoder, neighborhoodGeocoder } from "./infrastructure/geocoding/known-places.ts";
export { photonFound, photonGeocoder } from "./infrastructure/geocoding/photon.ts";
export { GeocodingHalt } from "./domain/ports.ts";
export { GeocodingTablesMissing, haltingGeocoding } from "./infrastructure/geocoding/geocoding-database.ts";
export { rememberingAnswers } from "./infrastructure/geocoding/remembering-answers.ts";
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
  judgeFrom,
  llmStagesFromEnv,
  type StageRunner,
} from "./infrastructure/llm/stage-specs.ts";
export { anthropicModels, anthropicSentBatches } from "./infrastructure/llm/anthropic.ts";
export { checkSubscription, type ClaudeAnswer, type ClaudeCall, claudeCodeModels, claudeLimitFrom, type ClaudeRunner, claudeStoppedText, onSubscription, spawnClaude } from "./infrastructure/llm/claude-code.ts";
export { type BatchJournal, memoryBatchJournal, UnconfirmedBatch } from "./infrastructure/llm/message-batches.ts";
export { type BeforePaying, checkedBeforePaying, claudeCheckedBeforePaying } from "./infrastructure/llm/before-paying.ts";
export { drizzleBatchJournal } from "./infrastructure/llm/drizzle-batch-journal.ts";
export { googleModels } from "./infrastructure/llm/google.ts";
export { openAiDecisions } from "./infrastructure/llm/openai-decisions.ts";
export { typeSafeJev } from "./infrastructure/llm/typesafe-jev.ts";
export { fetchLlmTransport, LlmHalt, type LlmRequest, type LlmResponse, type LlmTransport } from "./infrastructure/llm/transport.ts";
export { PROMPT_VERSION } from "./infrastructure/llm/prompts.ts";
