import { DISCARD_REASONS, type DiscardReason, type PublicationText } from "../../domain/extraction.ts";
import type { Classification, LlmUsage, PublicationClassifier, PublicationFilter } from "../../domain/ports.ts";
import { CONTEXT, DISCARD_REASON_GUIDE, FILTER_QUESTION, PROMPT_VERSION, REPORTS_INCIDENT_OPTION } from "./prompts.ts";
import { mapConcurrently } from "./transport.ts";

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
 * The filter and classifier of a decision model (OpenAI's Decisions API, TypeSafe's Jev): models that
 * pick answers instead of writing text, so they cannot extract. The filter passes a Publication when the
 * probability that it reports a crime reaches `threshold`, kept low because a lost Incident costs more
 * than a model call.
 */
export function decisionStages(name: string, decide: Decide, { threshold = 0.15, concurrency = 8 } = {}) {
  const run = async (publications: PublicationText[], question: "filter" | "classify") => {
    const answers = await mapConcurrently(publications, concurrency, (publication) => decide(publication, question));
    return { answers, usage: answers.map((answer) => answer.usage) };
  };
  return {
    filter: (): PublicationFilter => ({
      name: `${name}@${PROMPT_VERSION}`,
      async filter(publications) {
        const { answers, usage } = await run(publications, "filter");
        return { answers: answers.map(({ probability }) => ({ passes: (probability ?? 1) >= threshold })), usage };
      },
    }),
    classifier: (): PublicationClassifier => ({
      name: `${name}@${PROMPT_VERSION}`,
      async classify(publications) {
        const { answers, usage } = await run(publications, "classify");
        return {
          answers: answers.map(({ choice }): Classification => {
            if (choice === undefined || choice === INCIDENT_CHOICE) return { reportsIncident: true };
            const reason = (DISCARD_REASONS as readonly string[]).includes(choice) ? (choice as DiscardReason) : "other";
            return { reportsIncident: false, discardReason: reason };
          }),
          usage,
        };
      },
    }),
  };
}
