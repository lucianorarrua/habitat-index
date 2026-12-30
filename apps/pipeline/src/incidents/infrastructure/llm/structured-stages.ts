import type { PublicationText } from "../../domain/extraction.ts";
import type { DuplicateQuestion } from "../../domain/placement.ts";
import {
  type CallFailure,
  type DuplicateJudge,
  type IncidentExtractor,
  isCallFailure,
  type PairJudge,
  type PublicationClassifier,
  type PublicationFilter,
  type RecordSpend,
  type StageResult,
} from "../../domain/ports.ts";
import { parseClassification, parseDuplicateVerdict, parseExtraction, parseFilterAnswer } from "./answers.ts";
import {
  CLASSIFIER_SCHEMA,
  CLASSIFIER_SYSTEM,
  DOUBT_PROMPT_VERSION,
  DOUBT_SYSTEM,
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
  RECALL_PROMPT_VERSION,
  RECALL_SYSTEM,
  recallPrompt,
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
  recall: { stage: "deduplicate", system: RECALL_SYSTEM, schema: JUDGE_SCHEMA },
  doubts: { stage: "deduplicate", system: DOUBT_SYSTEM, schema: JUDGE_SCHEMA },
} as const satisfies Record<string, StructuredTask>;

/** One question for a model: its user turn, and a key that names it in errors (a Publication's URL). */
export type ModelRequest = { key: string; prompt: string };

/** Asks a model the task about every request, answering one JSON object per request, in order. See `StageResult` for `record`. */
export type StructuredCall = (requests: ModelRequest[], task: StructuredTask, record?: RecordSpend) => Promise<StageResult<Record<string, unknown>>>;

/** Which of the requests an earlier run already sent and paid for, so asking again only reads their answers. */
export type AlreadySent = (requests: ModelRequest[], task: StructuredTask) => Promise<boolean[]>;

/** Parses each answer into the stage's shape, leaving failures as they are. */
const mapAnswers = <A>({ answers, usage }: StageResult<Record<string, unknown>>, parse: (answer: Record<string, unknown>) => A) => ({
  answers: answers.map((answer): A | CallFailure => (isCallFailure(answer) ? answer : parse(answer))),
  usage,
});

const asRequests = (publications: PublicationText[]): ModelRequest[] =>
  publications.map((publication) => ({ key: publication.url, prompt: publicationPrompt(publication) }));

/** The most a provider's call for one request can cost, given every text it sends and the task's stage. */
export type StructuredCostBound = (texts: string[], stage: StructuredTask["stage"]) => number;

/** The LLM stages of a provider whose models answer JSON against a schema (Anthropic, by API or through Claude Code, and Google). */
export function structuredStages(adapter: string, call: StructuredCall, maxCost: StructuredCostBound, alreadySent?: AlreadySent) {
  const name = `${adapter}@${PROMPT_VERSION}`;
  const boundOf = (task: StructuredTask, prompt: string) => maxCost([task.system, JSON.stringify(task.schema), prompt], task.stage);
  const maxCostOf = (task: StructuredTask) => (publication: PublicationText) => boundOf(task, publicationPrompt(publication));
  const paidFor = <T>(task: StructuredTask, toRequests: (items: T[]) => ModelRequest[]) =>
    alreadySent && { alreadyPaid: (items: T[]) => alreadySent(toRequests(items), task) };
  function pairJudge<Q extends DuplicateQuestion>(version: string, task: StructuredTask, promptOf: (question: Q) => string): PairJudge<Q> {
    const asJudgeRequests = (questions: Q[]): ModelRequest[] => questions.map((question) => ({ key: `${question.a.id} / ${question.b.id}`, prompt: promptOf(question) }));
    return {
      name: `${adapter}@${version}`,
      maxCostUsd: (question) => boundOf(task, promptOf(question)),
      ...paidFor(task, asJudgeRequests),
      async judge(questions, record) {
        return mapAnswers(await call(asJudgeRequests(questions), task, record), parseDuplicateVerdict);
      },
    };
  }
  return {
    filter: (): PublicationFilter => ({
      name,
      maxCostUsd: maxCostOf(TASKS.filter),
      ...paidFor(TASKS.filter, asRequests),
      async filter(publications, record) {
        return mapAnswers(await call(asRequests(publications), TASKS.filter, record), parseFilterAnswer);
      },
    }),
    classifier: (): PublicationClassifier => ({
      name,
      maxCostUsd: maxCostOf(TASKS.classify),
      ...paidFor(TASKS.classify, asRequests),
      async classify(publications, record) {
        return mapAnswers(await call(asRequests(publications), TASKS.classify, record), parseClassification);
      },
    }),
    extractor: (): IncidentExtractor => ({
      name,
      maxCostUsd: maxCostOf(TASKS.extract),
      ...paidFor(TASKS.extract, asRequests),
      async extract(publications, record) {
        return mapAnswers(await call(asRequests(publications), TASKS.extract, record), parseExtraction);
      },
    }),
    judge: (): DuplicateJudge => ({
      ...pairJudge(JUDGE_PROMPT_VERSION, TASKS.deduplicate, duplicatePrompt),
      recall: pairJudge(RECALL_PROMPT_VERSION, TASKS.recall, recallPrompt),
      doubts: pairJudge(DOUBT_PROMPT_VERSION, TASKS.doubts, recallPrompt),
    }),
  };
}
