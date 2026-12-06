import type { IncidentExtractor, PublicationClassifier, PublicationFilter } from "../../domain/ports.ts";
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
 */
export type StageSpec = string;

/** The stages' default adapters until the evaluation picks each one; `.env.local` overrides them. */
export const DEFAULT_STAGE_SPECS = {
  filter: "keyword",
  classifier: "anthropic:claude-haiku-5-5",
  extractor: "anthropic:claude-sonnet-5-5",
};

type Provider = {
  filter?: () => PublicationFilter;
  classifier?: () => PublicationClassifier;
  extractor?: () => IncidentExtractor;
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

/**
 * The LLM stages the environment names (`LLM_FILTER`, `LLM_CLASSIFIER`, `LLM_EXTRACTOR`), falling back
 * to the defaults. API keys are read only when a model is called.
 */
export function llmStagesFromEnv(env: NodeJS.ProcessEnv = process.env) {
  const transport = fetchLlmTransport();
  return {
    filter: filterFrom(env.LLM_FILTER || DEFAULT_STAGE_SPECS.filter, transport),
    classifier: classifierFrom(env.LLM_CLASSIFIER || DEFAULT_STAGE_SPECS.classifier, transport),
    extractor: extractorFrom(env.LLM_EXTRACTOR || DEFAULT_STAGE_SPECS.extractor, transport),
  };
}
