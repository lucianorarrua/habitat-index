import type { PublicationText } from "../../domain/extraction.ts";
import type { LlmUsage } from "../../domain/ports.ts";
import { parseJson, type Price, priceOf, usageCost } from "./answers.ts";
import { publicationPrompt } from "./prompts.ts";
import { type StructuredCall, type StructuredTask, structuredStages } from "./structured-stages.ts";
import { callJson, type LlmTransport, LlmUnusableAnswer, mapConcurrently } from "./transport.ts";

const API = "https://api.anthropic.com/v1";
const API_VERSION = "2026-10-21";

/** Standard prices, USD per million tokens; the Message Batches API charges half. */
export const ANTHROPIC_PRICES: Record<string, Price> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
};

/** Effort per stage: the yes/no stages need little thought, extraction some. */
const EFFORT = { filter: "low", classify: "low", extract: "medium" } as const;
const MAX_TOKENS = { filter: 2048, classify: 2048, extract: 16_000 } as const;

type Message = {
  content: { type: string; text?: string }[];
  stop_reason: string | null;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens?: number | null;
    cache_read_input_tokens?: number | null;
  };
};

type Batch = { id: string; processing_status: "in_progress" | "canceling" | "ended"; results_url: string | null };

type BatchResult = {
  custom_id: string;
  result: { type: "succeeded"; message: Message } | { type: "errored" | "canceled" | "expired"; error?: unknown };
};

export type AnthropicOptions = {
  model: string;
  transport: LlmTransport;
  apiKey: () => string;
  /** Sends each stage's Publications as one Message Batch (half price, up to 24 h): for command-line runs, not the worker. */
  batch?: boolean;
  pollIntervalMs?: number;
  concurrency?: number;
};

/**
 * Claude models through the Messages API, answering with structured outputs against each stage's
 * JSON schema. The system prompt is cached, since it repeats for every Publication.
 */
export function anthropicModels({ model, transport, apiKey, batch = false, pollIntervalMs = 30_000, concurrency = 4 }: AnthropicOptions) {
  const price = priceOf(ANTHROPIC_PRICES, model, "Anthropic");
  const headers = () => ({ "x-api-key": apiKey(), "anthropic-version": API_VERSION });

  const params = (publication: PublicationText, task: StructuredTask) => ({
    model,
    max_tokens: MAX_TOKENS[task.stage],
    system: [{ type: "text", text: task.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: publicationPrompt(publication) }],
    output_config: { effort: EFFORT[task.stage], format: { type: "json_schema", schema: task.schema } },
  });

  /** Cache writes and reads are billed as plain input: a slight overestimate keeps the budget safe. */
  const usageOf = (message: Message, discount: number): LlmUsage => {
    const { input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens } = message.usage;
    const input = input_tokens + (cache_creation_input_tokens ?? 0) + (cache_read_input_tokens ?? 0);
    return usageCost(model, price, input, output_tokens, discount);
  };

  const answerOf = (message: Message, url: string) => {
    if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") {
      throw new LlmUnusableAnswer(`${model} stopped with "${message.stop_reason}" on ${url}.`);
    }
    const text = message.content.find((block) => block.type === "text")?.text;
    if (text === undefined) throw new LlmUnusableAnswer(`${model} gave no text for ${url}.`);
    return parseJson(text);
  };

  const oneByOne: StructuredCall = async (publications, task) => {
    const results = await mapConcurrently(publications, concurrency, async (publication) => {
      const message = await callJson<Message>(transport, {
        method: "POST",
        url: `${API}/messages`,
        headers: headers(),
        body: params(publication, task),
      });
      return { answer: answerOf(message, publication.url), usage: usageOf(message, 1) };
    });
    return { answers: results.map((r) => r.answer), usage: results.map((r) => r.usage) };
  };

  const batched: StructuredCall = async (publications, task) => {
    let current = await callJson<Batch>(transport, {
      method: "POST",
      url: `${API}/messages/batches`,
      headers: headers(),
      body: { requests: publications.map((publication, i) => ({ custom_id: `p${i}`, params: params(publication, task) })) },
    });
    while (current.processing_status !== "ended") {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      current = await callJson<Batch>(transport, { method: "GET", url: `${API}/messages/batches/${current.id}`, headers: headers() });
    }
    const response = await transport({
      method: "GET",
      url: current.results_url ?? `${API}/messages/batches/${current.id}/results`,
      headers: headers(),
    });
    // Results come in any order: they are matched back by custom_id.
    const results = new Map<string, BatchResult["result"]>();
    for (const line of response.body.split("\n").filter((l) => l.trim() !== "")) {
      const { custom_id, result } = JSON.parse(line) as BatchResult;
      results.set(custom_id, result);
    }
    const answers = publications.map((publication, i) => {
      const result = results.get(`p${i}`);
      if (result?.type !== "succeeded") {
        throw new LlmUnusableAnswer(`Batch ${current.id} did not succeed for ${publication.url}: ${result?.type ?? "missing"}.`);
      }
      return { answer: answerOf(result.message, publication.url), usage: usageOf(result.message, 0.5) };
    });
    return { answers: answers.map((a) => a.answer), usage: answers.map((a) => a.usage) };
  };

  return structuredStages(`anthropic/${model}${batch ? "+batch" : ""}`, batch ? batched : oneByOne);
}
