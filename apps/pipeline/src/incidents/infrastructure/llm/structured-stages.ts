import type { PublicationText } from "../../domain/extraction.ts";
import type { IncidentExtractor, LlmUsage, PublicationClassifier, PublicationFilter } from "../../domain/ports.ts";
import { parseClassification, parseExtraction, parseFilterAnswer } from "./answers.ts";
import {
  CLASSIFIER_SCHEMA,
  CLASSIFIER_SYSTEM,
  EXTRACTOR_SCHEMA,
  EXTRACTOR_SYSTEM,
  FILTER_SCHEMA,
  FILTER_SYSTEM,
  PROMPT_VERSION,
} from "./prompts.ts";

/** One stage's instructions for a model that answers JSON against a schema. */
export type StructuredTask = {
  stage: "filter" | "classify" | "extract";
  system: string;
  schema: Record<string, unknown>;
};

export const TASKS = {
  filter: { stage: "filter", system: FILTER_SYSTEM, schema: FILTER_SCHEMA },
  classify: { stage: "classify", system: CLASSIFIER_SYSTEM, schema: CLASSIFIER_SCHEMA },
  extract: { stage: "extract", system: EXTRACTOR_SYSTEM, schema: EXTRACTOR_SCHEMA },
} as const satisfies Record<string, StructuredTask>;

/** Asks a model the task about every Publication, answering one JSON object per Publication, in order. */
export type StructuredCall = (
  publications: PublicationText[],
  task: StructuredTask,
) => Promise<{ answers: Record<string, unknown>[]; usage: LlmUsage[] }>;

/** The three LLM stages of a provider whose models answer JSON against a schema (Anthropic, Google). */
export function structuredStages(name: string, call: StructuredCall) {
  return {
    filter: (): PublicationFilter => ({
      name: `${name}@${PROMPT_VERSION}`,
      async filter(publications) {
        const { answers, usage } = await call(publications, TASKS.filter);
        return { answers: answers.map(parseFilterAnswer), usage };
      },
    }),
    classifier: (): PublicationClassifier => ({
      name: `${name}@${PROMPT_VERSION}`,
      async classify(publications) {
        const { answers, usage } = await call(publications, TASKS.classify);
        return { answers: answers.map(parseClassification), usage };
      },
    }),
    extractor: (): IncidentExtractor => ({
      name,
      promptVersion: PROMPT_VERSION,
      async extract(publications) {
        const { answers, usage } = await call(publications, TASKS.extract);
        return { answers: answers.map(parseExtraction), usage };
      },
    }),
  };
}
