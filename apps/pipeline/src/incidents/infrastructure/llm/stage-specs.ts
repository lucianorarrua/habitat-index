import type { DuplicateJudge, IncidentExtractor, PublicationClassifier, PublicationFilter } from "../../domain/ports.ts";
import { keywordFilter } from "../keyword-filter.ts";
import { anthropicModels } from "./anthropic.ts";
import { googleModels } from "./google.ts";
import { openAiDecisions } from "./openai-decisions.ts";
import { fetchLlmTransport, type LlmTransport, requireKey } from "./transport.ts";
import { typeSafeJev } from "./typesafe-jev.ts";

/**
 * A stage's adapter, named as `provider[:model][:batch]`:
 * - `keyword` (filter only, free);
 * - `anthropic:<model>[:batch]`, e.g. `anthropic:claude-haiku-5-5`;
 * - `google:<model>`, e.g. `google:gemini-2.5-flash-lite`;
 * - `openai-decisions[:<model>]` and `jev[:<model>]` (filter and classifier only: they do not extract).
 *
 * The duplicate judge takes `anthropic:<model>` or `google:<model>`.
 */
export type StageSpec = string;

/** The stages' default adapters until the evaluation picks each one; `.env.local` overrides them. */
export const DEFAULT_STAGE_SPECS = {
  filter: "keyword",
  classifier: "anthropic:claude-haiku-5-5",
  extractor: "anthropic:claude-sonnet-5-5",
  judge: "anthropic:claude-haiku-5-5",
};

type Provider = {
  filter?: () => PublicationFilter;
  classifier?: () => PublicationClassifier;
  extractor?: () => IncidentExtractor;
  judge?: () => DuplicateJudge;
};

function provider(spec: StageSpec, transport: LlmTransport): Provider {
  const [name = "", model, mode] = spec.split(":");
  switch (name) {
    case "keyword":
      return { filter: keywordFilter };
    case "anthropic":
      if (!model) break;
      return anthropicModels({ model, transport, apiKey: () => requireKey("ANTHROPIC_API_KEY"), batch: mode === "batch" });
    case "google":
      if (!model) break;
      return googleModels({ model, transport, apiKey: () => requireKey("GEMINI_API_KEY") });
    case "openai-decisions":
      return openAiDecisions({ model, transport, apiKey: () => requireKey("OPENAI_API_KEY") });
    case "jev":
      return typeSafeJev({ model, transport, apiKey: () => requireKey("TYPESAFE_API_KEY") });
  }
  throw new Error(`Unknown model "${spec}". Options: keyword, anthropic:<model>, google:<model>, openai-decisions, jev.`);
}

function stage<K extends keyof Provider>(spec: StageSpec, kind: K, transport: LlmTransport): NonNullable<Provider[K]> {
  const make = provider(spec, transport)[kind];
  if (!make) throw new Error(`"${spec}" cannot act as the ${kind}.`);
  return make as NonNullable<Provider[K]>;
}

export const filterFrom = (spec: StageSpec, transport: LlmTransport = fetchLlmTransport()) => stage(spec, "filter", transport)();
export const classifierFrom = (spec: StageSpec, transport: LlmTransport = fetchLlmTransport()) =>
  stage(spec, "classifier", transport)();
export const extractorFrom = (spec: StageSpec, transport: LlmTransport = fetchLlmTransport()) =>
  stage(spec, "extractor", transport)();
export const judgeFrom = (spec: StageSpec, transport: LlmTransport = fetchLlmTransport()) => stage(spec, "judge", transport)();

/**
 * Where the stages run: `jobs` in pg-boss jobs (the `worker`, and `scan`, which works the jobs it
 * causes), `command` in a one-off command such as `assess`.
 */
export type StageRunner = "jobs" | "command";

/**
 * Why a spec cannot run in pg-boss jobs, or `undefined` when it can:
 * - a Message Batch (`:batch`) can take up to 24 h, while a job expires within minutes and is then
 *   retried, sending and paying for the batch again;
 * - OpenAI's Decisions API has no published price yet, so its spend would be a guess (see
 *   `OPENAI_DECISIONS_PRICES`). `evaluate` and `assess` may still use it.
 */
function unfitForJobs(spec: StageSpec): string | undefined {
  const [name, , mode] = spec.split(":");
  if (mode === "batch") return "a Message Batch can take up to 24 h, longer than a job may run; use it only with the assess command";
  if (name === "openai-decisions") return "OpenAI has not published the Decisions API's price yet, so its spend cannot be budgeted";
  return undefined;
}

/**
 * The LLM stages the environment names (`LLM_FILTER`, `LLM_CLASSIFIER`, `LLM_EXTRACTOR`, `LLM_DEDUPLICATOR`), falling back
 * to the defaults. For `jobs`, a spec that cannot run in a job is refused up front, so the worker does
 * not start with it. API keys are read only when a model is called.
 */
export function llmStagesFromEnv(env: NodeJS.ProcessEnv = process.env, runner: StageRunner = "command") {
  const specs = {
    LLM_FILTER: env.LLM_FILTER || DEFAULT_STAGE_SPECS.filter,
    LLM_CLASSIFIER: env.LLM_CLASSIFIER || DEFAULT_STAGE_SPECS.classifier,
    LLM_EXTRACTOR: env.LLM_EXTRACTOR || DEFAULT_STAGE_SPECS.extractor,
    LLM_DEDUPLICATOR: env.LLM_DEDUPLICATOR || DEFAULT_STAGE_SPECS.judge,
  };
  if (runner === "jobs") {
    for (const [variable, spec] of Object.entries(specs)) {
      const reason = unfitForJobs(spec);
      if (reason) throw new Error(`${variable}="${spec}" cannot run in the pipeline's jobs: ${reason}.`);
    }
  }
  const transport = fetchLlmTransport();
  return {
    filter: filterFrom(specs.LLM_FILTER, transport),
    classifier: classifierFrom(specs.LLM_CLASSIFIER, transport),
    extractor: extractorFrom(specs.LLM_EXTRACTOR, transport),
    judge: judgeFrom(specs.LLM_DEDUPLICATOR, transport),
  };
}
