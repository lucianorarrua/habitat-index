import { DISCARD_REASONS, type DiscardReason, type PublicationText } from "../../domain/extraction.ts";
import type { Classification, LlmUsage, PublicationClassifier, PublicationFilter, RecordSpend, StageResult } from "../../domain/ports.ts";
import { maxCallCost, type Price } from "./answers.ts";
import { CONTEXT, DISCARD_REASON_GUIDE, FILTER_QUESTION, PROMPT_VERSION, publicationPrompt, REPORTS_INCIDENT_OPTION } from "./prompts.ts";
import { callEach } from "./transport.ts";

/** The value of the classification choice that means the Publication reports an Incident. */
export const INCIDENT_CHOICE = "incident";

/** The classification choice's options: reporting an Incident, or each discard reason. */
export const CLASSIFICATION_OPTIONS: Record<string, string> = {
  [INCIDENT_CHOICE]: REPORTS_INCIDENT_OPTION,
  ...DISCARD_REASON_GUIDE,
};

export const FILTER_INSTRUCTIONS = `${CONTEXT}\n\n${FILTER_QUESTION}`;
export const CLASSIFIER_INSTRUCTIONS = `${CONTEXT}\n\nDoes this news item report at least one Incident? If not, why not?`;

/** A decision model's answers about one Publication: how likely it reports a crime, and the option it picked. */
export type Decide = (
  publication: PublicationText,
  question: "filter" | "classify",
) => Promise<{ probability?: number; choice?: string; usage: LlmUsage }>;

/**
 * The probability from which the filter passes a Publication. Provisional: picked by hand, not yet
 * measured; the evaluation against the golden set (`evaluate`) must settle it before a decision model
 * filters in production.
 */
const PROVISIONAL_THRESHOLD = 0.15;

/** These models pick an answer instead of writing one: a generous bound on what they bill as output. */
const MAX_OUTPUT_TOKENS = 1000;

/**
 * The filter and classifier of a decision model (OpenAI's Decisions API, TypeSafe's Jev): models that
 * pick answers instead of writing text, so they cannot extract. The filter passes a Publication when the
 * probability that it reports a crime reaches `threshold`, kept low because a lost Incident costs more
 * than a model call.
 */
export function decisionStages(adapter: string, price: Price, decide: Decide, { threshold = PROVISIONAL_THRESHOLD, concurrency = 8 } = {}) {
  const name = `${adapter}@${PROMPT_VERSION}`;
  const maxCostOf = (instructions: string) => (publication: PublicationText) =>
    maxCallCost(price, [instructions, JSON.stringify(CLASSIFICATION_OPTIONS), publicationPrompt(publication)], MAX_OUTPUT_TOKENS);
  const run = <A>(
    publications: PublicationText[],
    question: "filter" | "classify",
    record: RecordSpend | undefined,
    read: (decision: { probability?: number; choice?: string }) => A,
  ): Promise<StageResult<A>> =>
    callEach(publications, { concurrency, record }, async (publication) => {
      const { usage, ...decision } = await decide(publication, question);
      return { answer: read(decision), usage };
    });
  return {
    filter: (): PublicationFilter => ({
      name,
      maxCostUsd: maxCostOf(FILTER_INSTRUCTIONS),
      filter: (publications, record) => run(publications, "filter", record, ({ probability }) => ({ passes: (probability ?? 1) >= threshold })),
    }),
    classifier: (): PublicationClassifier => ({
      name,
      maxCostUsd: maxCostOf(CLASSIFIER_INSTRUCTIONS),
      classify: (publications, record) =>
        run(publications, "classify", record, ({ choice }): Classification => {
          if (choice === undefined || choice === INCIDENT_CHOICE) return { reportsIncident: true };
          const reason = (DISCARD_REASONS as readonly string[]).includes(choice) ? (choice as DiscardReason) : "other";
          return { reportsIncident: false, discardReason: reason };
        }),
    }),
  };
}
