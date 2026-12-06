import { parseJson, type Price, priceOf, usageCost } from "./answers.ts";
import { publicationPrompt } from "./prompts.ts";
import { type StructuredCall, structuredStages } from "./structured-stages.ts";
import { callJson, type LlmTransport, LlmUnusableAnswer, mapConcurrently } from "./transport.ts";

const API = "https://generativelanguage.googleapis.com/v1beta";

/** Google's small models, standard prices in USD per million tokens (paid tier, text). */
export const GOOGLE_PRICES: Record<string, Price> = {
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
};

type GenerateContentResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
};

export type GoogleOptions = { model: string; transport: LlmTransport; apiKey: () => string; concurrency?: number };

/** Gemini models through `generateContent`, answering JSON against each stage's schema. */
export function googleModels({ model, transport, apiKey, concurrency = 4 }: GoogleOptions) {
  const price = priceOf(GOOGLE_PRICES, model, "Google");

  const call: StructuredCall = async (publications, task) => {
    const results = await mapConcurrently(publications, concurrency, async (publication) => {
      const response = await callJson<GenerateContentResponse>(transport, {
        method: "POST",
        url: `${API}/models/${model}:generateContent`,
        headers: { "x-goog-api-key": apiKey() },
        body: {
          systemInstruction: { parts: [{ text: task.system }] },
          contents: [{ role: "user", parts: [{ text: publicationPrompt(publication) }] }],
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: task.schema },
        },
      });
      const candidate = response.candidates?.[0];
      const text = candidate?.content?.parts?.map((part) => part.text ?? "").join("");
      if (!text || (candidate?.finishReason && candidate.finishReason !== "STOP")) {
        throw new LlmUnusableAnswer(`${model} stopped with "${candidate?.finishReason ?? "no candidate"}" on ${publication.url}.`);
      }
      const meta = response.usageMetadata ?? {};
      // Thinking tokens are billed as output.
      const output = (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0);
      return { answer: parseJson(text), usage: usageCost(model, price, meta.promptTokenCount ?? 0, output) };
    });
    return { answers: results.map((r) => r.answer), usage: results.map((r) => r.usage) };
  };

  return structuredStages(`google/${model}`, call);
}
