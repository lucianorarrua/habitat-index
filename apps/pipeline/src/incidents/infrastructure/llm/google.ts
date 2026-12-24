import { maxCallCost, parseJson, type Price, priceOf, usageCost } from "./answers.ts";
import { type StructuredCall, structuredStages } from "./structured-stages.ts";
import { callEach, callJson, type LlmTransport, LlmUnusableAnswer } from "./transport.ts";

const API = "https://generativelanguage.googleapis.com/v1beta";

/** Google's small models, standard prices in USD per million tokens (paid tier, text). */
export const GOOGLE_PRICES: Record<string, Price> = {
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
};

/** The most these models write in one answer, thinking included: no lower limit is asked for. */
const MAX_OUTPUT_TOKENS = 65_536;

type GenerateContentResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
};

export type GoogleOptions = { model: string; transport: LlmTransport; apiKey: () => string; concurrency?: number };

/** Gemini models through `generateContent`, answering JSON against each stage's schema. */
export function googleModels({ model, transport, apiKey, concurrency = 4 }: GoogleOptions) {
  const price = priceOf(GOOGLE_PRICES, model, "Google");

  const call: StructuredCall = (requests, task, record) =>
    callEach(requests, { concurrency, record }, async (request) => {
      const response = await callJson<GenerateContentResponse>(transport, {
        method: "POST",
        url: `${API}/models/${model}:generateContent`,
        headers: { "x-goog-api-key": apiKey() },
        body: {
          systemInstruction: { parts: [{ text: task.system }] },
          contents: [{ role: "user", parts: [{ text: request.prompt }] }],
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: task.schema },
        },
      });
      const meta = response.usageMetadata ?? {};
      // Thinking tokens are billed as output.
      const output = (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0);
      const usage = usageCost(model, price, meta.promptTokenCount ?? 0, output);
      const candidate = response.candidates?.[0];
      const text = candidate?.content?.parts?.map((part) => part.text ?? "").join("");
      if (!text || (candidate?.finishReason && candidate.finishReason !== "STOP")) {
        throw new LlmUnusableAnswer(`${model} stopped with "${candidate?.finishReason ?? "no candidate"}" on ${request.key}.`, usage);
      }
      try {
        return { answer: parseJson(text), usage };
      } catch {
        throw new LlmUnusableAnswer(`${model} answered invalid JSON on ${request.key}.`, usage);
      }
    });

  return structuredStages(`google/${model}`, call, (texts) => maxCallCost(price, texts, MAX_OUTPUT_TOKENS));
}
