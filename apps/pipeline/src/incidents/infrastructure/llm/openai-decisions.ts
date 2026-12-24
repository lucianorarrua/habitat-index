import { type Price, priceOf, usageCost } from "./answers.ts";
import { CLASSIFICATION_OPTIONS, CLASSIFIER_INSTRUCTIONS, decisionStages, FILTER_INSTRUCTIONS } from "./decision-stages.ts";
import { publicationPrompt } from "./prompts.ts";
import { callJson, type LlmTransport } from "./transport.ts";

const API = "https://api.openai.com/v1";

/**
 * USD per million tokens. OpenAI had not published the Decisions API's prices when this was written;
 * this placeholder is deliberately high so the budget errs on the safe side. Until the published price
 * replaces it, the worker refuses this adapter (`llmStagesFromEnv`); `evaluate` and `assess` may use it.
 */
export const OPENAI_DECISIONS_PRICES: Record<string, Price> = {
  "gpt-6-luna": { input: 2.5, output: 10 },
};

type Answer =
  | { type: "predicate"; name: string; probability: number }
  | { type: "choice"; name: string; choice: string | boolean; confidence: number }
  | { type: "refusal"; name: string | null };

type Decision = { answers: Answer[]; usage: { input_tokens: number; output_tokens: number } };

export type OpenAiDecisionsOptions = { model?: string; transport: LlmTransport; apiKey: () => string; threshold?: number };

/** OpenAI's Decisions API (`POST /v1/decisions`): one predicate to filter, one choice to classify. */
export function openAiDecisions({ model = "gpt-6-luna", transport, apiKey, threshold }: OpenAiDecisionsOptions) {
  const price = priceOf(OPENAI_DECISIONS_PRICES, model, "OpenAI Decisions");
  return decisionStages(
    `openai-decisions/${model}`,
    price,
    async (publication, question) => {
      const decision = await callJson<Decision>(transport, {
        method: "POST",
        url: `${API}/decisions`,
        headers: { authorization: `Bearer ${apiKey()}` },
        body: {
          model,
          input: publicationPrompt(publication),
          questions: [
            question === "filter"
              ? { type: "predicate", name: "crime", instructions: FILTER_INSTRUCTIONS }
              : {
                  type: "choice",
                  name: "crime",
                  instructions: CLASSIFIER_INSTRUCTIONS,
                  choices: Object.entries(CLASSIFICATION_OPTIONS).map(([value, description]) => ({ value, description })),
                },
          ],
        },
      });
      const usage = usageCost(model, price, decision.usage.input_tokens, decision.usage.output_tokens);
      // A refused question is treated as a yes, so a Publication is never lost to a refusal.
      const answer = decision.answers[0];
      if (answer?.type === "predicate") return { probability: answer.probability, usage };
      if (answer?.type === "choice") return { choice: String(answer.choice), usage };
      return { usage };
    },
    { threshold },
  );
}
