import { type CallFailure, callFailure, type LlmUsage, type SentBatches } from "../../domain/ports.ts";
import { maxCallCost, parseJson, type Price, priceOf, usageCost } from "./answers.ts";
import { type BatchJournal, type Message, messageBatches } from "./message-batches.ts";
import { type AlreadySent, type ModelRequest, type StructuredCall, type StructuredTask, structuredStages } from "./structured-stages.ts";
import { callEach, callJson, type LlmTransport, LlmUnusableAnswer } from "./transport.ts";

const API = "https://api.anthropic.com/v1";
const API_VERSION = "2026-10-21";

/** Standard prices, USD per million tokens; the Message Batches API charges half. */
export const ANTHROPIC_PRICES: Record<string, Price> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
};

/** What a call sent in a Message Batch costs, against its standard price. */
const BATCH_DISCOUNT = 0.5;

/** What a token written to the prompt cache costs, against a plain input token. */
const CACHE_WRITE_PRICE = 1.25;

/** How much thought each stage asks of Claude: the yes/no stages need little, extraction some. */
export const EFFORT = { filter: "low", classify: "low", extract: "medium", deduplicate: "low" } as const;
const MAX_TOKENS = { filter: 2048, classify: 2048, extract: 16_000, deduplicate: 2048 } as const;

const headersWith = (apiKey: () => string) => () => ({ "x-api-key": apiKey(), "anthropic-version": API_VERSION });

/** Cache reads are counted as plain input, a slight overestimate, and cache writes with their surcharge. */
function usageOf(model: string, message: Message, discount: number): LlmUsage {
  const price = priceOf(ANTHROPIC_PRICES, model, "Anthropic");
  const { input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens } = message.usage;
  const input = input_tokens + (cache_creation_input_tokens ?? 0) + (cache_read_input_tokens ?? 0);
  const usage = usageCost(model, price, input, output_tokens, discount);
  const surcharge = (cache_creation_input_tokens ?? 0) * (CACHE_WRITE_PRICE - 1) * (price.input / 1_000_000) * discount;
  return { ...usage, costUsd: usage.costUsd + surcharge };
}

type BatchesOptions = Pick<AnthropicOptions, "transport" | "apiKey" | "journal" | "pollIntervalMs">;

const batchesOf = ({ apiKey, ...options }: BatchesOptions) =>
  messageBatches({ ...options, headers: headersWith(apiKey), costOf: (model, message) => usageOf(model, message, BATCH_DISCOUNT) });

/** What an interrupted run left under way, of any model, for the next one to settle before it trusts its budget. */
export const anthropicSentBatches = (options: BatchesOptions): SentBatches => batchesOf(options);

export type AnthropicOptions = {
  model: string;
  transport: LlmTransport;
  apiKey: () => string;
  /** Sends each stage's Publications as one Message Batch (half price, up to 24 h): for command-line runs, not the worker. */
  batch?: boolean;
  /** Where the batches sent are remembered across runs, and their cost recorded; without it, for this run alone. */
  journal?: BatchJournal;
  pollIntervalMs?: number;
  concurrency?: number;
};

/**
 * Claude models through the Messages API, answering with structured outputs against each stage's
 * JSON schema. The system prompt is cached, since it repeats for every Publication.
 */
export function anthropicModels({ model, transport, apiKey, batch = false, journal, pollIntervalMs, concurrency = 4 }: AnthropicOptions) {
  const price = priceOf(ANTHROPIC_PRICES, model, "Anthropic");
  const headers = headersWith(apiKey);

  const params = (request: ModelRequest, task: StructuredTask) => ({
    model,
    max_tokens: MAX_TOKENS[task.stage],
    system: [{ type: "text", text: task.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: request.prompt }],
    output_config: { effort: EFFORT[task.stage], format: { type: "json_schema", schema: task.schema } },
  });

  /** The message's JSON answer; a refusal or a truncated answer is unusable, though still paid for. */
  const answerOf = (message: Message, key: string, usage: LlmUsage) => {
    if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") {
      throw new LlmUnusableAnswer(`${model} stopped with "${message.stop_reason}" on ${key}.`, usage);
    }
    const text = message.content.find((block) => block.type === "text")?.text;
    if (text === undefined) throw new LlmUnusableAnswer(`${model} gave no text for ${key}.`, usage);
    try {
      return parseJson(text);
    } catch {
      throw new LlmUnusableAnswer(`${model} answered invalid JSON on ${key}.`, usage);
    }
  };

  const oneByOne: StructuredCall = (requests, task, record) =>
    callEach(requests, { concurrency, record }, async (request) => {
      const message = await callJson<Message>(transport, {
        method: "POST",
        url: `${API}/messages`,
        headers: headers(),
        body: params(request, task),
      });
      const usage = usageOf(model, message, 1);
      return { answer: answerOf(message, request.key, usage), usage };
    });

  const batches = batchesOf({ transport, apiKey, journal, pollIntervalMs });

  /** One Message Batch for all the requests not sent yet. One the API rejects as invalid is that request's failure. */
  const batched: StructuredCall = async (requests, task) => {
    const { outcomes, usage } = await batches.run(
      requests.map((request) => ({ key: request.key, params: params(request, task) })),
      { stage: task.stage, model },
    );
    const answers = outcomes.map((outcome, i): Record<string, unknown> | CallFailure => {
      const { key } = requests[i]!;
      if ("rejection" in outcome) return callFailure(`${model} rejected the request for ${key}: ${outcome.rejection}`);
      try {
        return answerOf(outcome.message, key, usageOf(model, outcome.message, BATCH_DISCOUNT));
      } catch (error) {
        if (error instanceof LlmUnusableAnswer) return callFailure(error.message);
        throw error;
      }
    });
    return { answers, usage };
  };

  const alreadySent: AlreadySent = (requests, task) => batches.areSent(requests.map((request) => params(request, task)));

  return structuredStages(
    `anthropic/${model}${batch ? "+batch" : ""}`,
    batch ? batched : oneByOne,
    (texts, stage) => maxCallCost(price, texts, MAX_TOKENS[stage], batch ? BATCH_DISCOUNT : 1),
    batch ? alreadySent : undefined,
  );
}
