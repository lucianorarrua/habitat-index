import type { PublicationText } from "../../domain/extraction.ts";
import {
  type CallFailure,
  type DuplicateJudge,
  type IncidentExtractor,
  isCallFailure,
  type PublicationClassifier,
  type PublicationFilter,
  type StageResult,
} from "../../domain/ports.ts";
import { parseClassification, parseDuplicateVerdict, parseExtraction, parseFilterAnswer } from "./answers.ts";
import {
  CLASSIFIER_SCHEMA,
  CLASSIFIER_SYSTEM,
  duplicatePrompt,
  EXTRACTOR_SCHEMA,
  EXTRACTOR_SYSTEM,
  FILTER_SCHEMA,
  FILTER_SYSTEM,
  JUDGE_PROMPT_VERSION,
  JUDGE_SCHEMA,
  JUDGE_SYSTEM,
  PROMPT_VERSION,
  publicationPrompt,
} from "./prompts.ts";

/** One stage's instructions for a model that answers JSON against a schema. */
export type StructuredTask = {
  stage: "filter" | "classify" | "extract" | "deduplicate";
  system: string;
  schema: Record<string, unknown>;
};

export const TASKS = {
  filter: { stage: "filter", system: FILTER_SYSTEM, schema: FILTER_SCHEMA },
  classify: { stage: "classify", system: CLASSIFIER_SYSTEM, schema: CLASSIFIER_SCHEMA },
  extract: { stage: "extract", system: EXTRACTOR_SYSTEM, schema: EXTRACTOR_SCHEMA },
  deduplicate: { stage: "deduplicate", system: JUDGE_SYSTEM, schema: JUDGE_SCHEMA },
} as const satisfies Record<string, StructuredTask>;

/** One question for a model: its user turn, and a key that names it in errors (a Publication's URL). */
export type ModelRequest = { key: string; prompt: string };

/** Asks a model the task about every request, answering one JSON object per request, in order. */
export type StructuredCall = (requests: ModelRequest[], task: StructuredTask) => Promise<StageResult<Record<string, unknown>>>;

/** Parses each answer into the stage's shape, leaving failures as they are. */
const mapAnswers = <A>({ answers, usage }: StageResult<Record<string, unknown>>, parse: (answer: Record<string, unknown>) => A) => ({
  answers: answers.map((answer): A | CallFailure => (isCallFailure(answer) ? answer : parse(answer))),
  usage,
});

const asRequests = (publications: PublicationText[]): ModelRequest[] =>
  publications.map((publication) => ({ key: publication.url, prompt: publicationPrompt(publication) }));

/** The LLM stages of a provider whose models answer JSON against a schema (Anthropic, Google). */
export function structuredStages(adapter: string, call: StructuredCall) {
  const name = `${adapter}@${PROMPT_VERSION}`;
  return {
    filter: (): PublicationFilter => ({
      name,
      async filter(publications) {
        return mapAnswers(await call(asRequests(publications), TASKS.filter), parseFilterAnswer);
      },
    }),
    classifier: (): PublicationClassifier => ({
      name,
      async classify(publications) {
        return mapAnswers(await call(asRequests(publications), TASKS.classify), parseClassification);
      },
    }),
    extractor: (): IncidentExtractor => ({
      name,
      async extract(publications) {
        return mapAnswers(await call(asRequests(publications), TASKS.extract), parseExtraction);
      },
    }),
    judge: (): DuplicateJudge => ({
      name: `${adapter}@${JUDGE_PROMPT_VERSION}`,
      async judge(questions) {
        const requests = questions.map((question) => ({ key: `${question.a.id} / ${question.b.id}`, prompt: duplicatePrompt(question) }));
        return mapAnswers(await call(requests, TASKS.deduplicate), parseDuplicateVerdict);
      },
    }),
  };
}
