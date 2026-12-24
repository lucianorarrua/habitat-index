import { type Price, priceOf, usageCost } from "./answers.ts";
import { CLASSIFICATION_OPTIONS, CLASSIFIER_INSTRUCTIONS, decisionStages, FILTER_INSTRUCTIONS } from "./decision-stages.ts";
import { publicationPrompt } from "./prompts.ts";
import { callJson, type LlmTransport } from "./transport.ts";

const API = "https://api.typesafe.ai/v1";

/** USD per million tokens: TypeSafe bills input only; output tokens are free. */
export const TYPESAFE_PRICES: Record<string, Price> = {
  "jev-latest": { input: 0.042, output: 0 },
};

type Answer = { type: "noul"; noul: number } | { type: "choice"; choice: string; confidence: number };

type SystemOneResponse = { model: string; answers: Record<string, Answer>; usage: { input_tokens: number; output_tokens: number } };

export type TypeSafeJevOptions = { model?: string; transport: LlmTransport; apiKey: () => string; threshold?: number };

/** TypeSafe's Jev (`POST /v1/systemone`): a `noul` question to filter, a `choice` to classify. */
export function typeSafeJev({ model = "jev-latest", transport, apiKey, threshold }: TypeSafeJevOptions) {
  const price = priceOf(TYPESAFE_PRICES, model, "TypeSafe");
  return decisionStages(
    `typesafe/${model}`,
    price,
    async (publication, question) => {
      const response = await callJson<SystemOneResponse>(transport, {
        method: "POST",
        url: `${API}/systemone`,
        headers: { authorization: `Bearer ${apiKey()}` },
        body: {
          model,
          state: publicationPrompt(publication),
          questions: {
            crime:
              question === "filter"
                ? { type: "noul", instructions: FILTER_INSTRUCTIONS }
                : { type: "choice", instructions: CLASSIFIER_INSTRUCTIONS, criteria: CLASSIFICATION_OPTIONS },
          },
        },
      });
      const usage = usageCost(model, price, response.usage.input_tokens, response.usage.output_tokens);
      const answer = response.answers.crime;
      if (answer?.type === "noul") return { probability: answer.noul, usage };
      if (answer?.type === "choice") return { choice: answer.choice, usage };
      return { usage };
    },
    { threshold },
  );
}
