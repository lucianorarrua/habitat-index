import type { PublicationText } from "../../domain/extraction.ts";
import {
  type CallFailure,
  type IncidentExtractor,
  isCallFailure,
  type PublicationClassifier,
  type PublicationFilter,
  type StageResult,
} from "../../domain/ports.ts";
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
export type StructuredCall = (publications: PublicationText[], task: StructuredTask) => Promise<StageResult<Record<string, unknown>>>;

/** Parses each answer into the stage's shape, leaving failures as they are. */
const mapAnswers = <A>({ answers, usage }: StageResult<Record<string, unknown>>, parse: (answer: Record<string, unknown>) => A) => ({
  answers: answers.map((answer): A | CallFailure => (isCallFailure(answer) ? answer : parse(answer))),
  usage,
});

/** The three LLM stages of a provider whose models answer JSON against a schema (Anthropic, Google). */
export function structuredStages(adapter: string, call: StructuredCall) {
  const name = `${adapter}@${PROMPT_VERSION}`;
  return {
    filter: (): PublicationFilter => ({
      name,
      async filter(publications) {
        return mapAnswers(await call(publications, TASKS.filter), parseFilterAnswer);
      },
    }),
    classifier: (): PublicationClassifier => ({
      name,
      async classify(publications) {
        return mapAnswers(await call(publications, TASKS.classify), parseClassification);
      },
    }),
    extractor: (): IncidentExtractor => ({
      name,
      async extract(publications) {
        return mapAnswers(await call(publications, TASKS.extract), parseExtraction);
      },
    }),
  };
}
