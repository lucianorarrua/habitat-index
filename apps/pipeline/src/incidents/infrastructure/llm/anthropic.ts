import { createHash } from "node:crypto";
import { type CallFailure, callFailure, LlmStageError, type LlmUsage } from "../../domain/ports.ts";
import { maxCallCost, parseJson, type Price, priceOf, usageCost } from "./answers.ts";
import { type ModelRequest, type StructuredCall, type StructuredTask, structuredStages } from "./structured-stages.ts";
import { callEach, callJson, isTransient, LlmApiError, type LlmTransport, LlmUnusableAnswer } from "./transport.ts";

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

/** How many batches a request may go in before the stage gives up on it. */
const BATCH_ATTEMPTS = 3;

/** Failed GETs in a row before giving up on a batch: at one every 30 s, the 24 h a batch may take. */
const MAX_BATCH_GET_FAILURES = 2880;

/** Effort per stage: the yes/no stages need little thought, extraction some. */
const EFFORT = { filter: "low", classify: "low", extract: "medium", deduplicate: "low" } as const;
const MAX_TOKENS = { filter: 2048, classify: 2048, extract: 16_000, deduplicate: 2048 } as const;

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
  result:
    | { type: "succeeded"; message: Message }
    | { type: "errored"; error?: { error?: { type?: string; message?: string } } }
    | { type: "canceled" | "expired" };
};

/**
 * Remembers which batch carries each set of requests, by the hash of the requests, so a batch paid for is
 * read again rather than sent again. `billed` says its cost was already reported.
 */
export interface BatchJournal {
  find(requests: string): Promise<{ batchId: string; billed: boolean } | undefined>;
  save(requests: string, batchId: string): Promise<void>;
  markBilled(requests: string): Promise<void>;
  forget(requests: string): Promise<void>;
}

/** For the runs with nothing to take up again, such as an evaluation. */
const NO_JOURNAL: BatchJournal = {
  find: async () => undefined,
  save: async () => {},
  markBilled: async () => {},
  forget: async () => {},
};

export type AnthropicOptions = {
  model: string;
  transport: LlmTransport;
  apiKey: () => string;
  /** Sends each stage's Publications as one Message Batch (half price, up to 24 h): for command-line runs, not the worker. */
  batch?: boolean;
  /** Where the batches sent are remembered across runs. */
  journal?: BatchJournal;
  pollIntervalMs?: number;
  concurrency?: number;
};

/**
 * Claude models through the Messages API, answering with structured outputs against each stage's
 * JSON schema. The system prompt is cached, since it repeats for every Publication.
 */
export function anthropicModels({ model, transport, apiKey, batch = false, journal = NO_JOURNAL, pollIntervalMs = 30_000, concurrency = 4 }: AnthropicOptions) {
  const price = priceOf(ANTHROPIC_PRICES, model, "Anthropic");
  const headers = () => ({ "x-api-key": apiKey(), "anthropic-version": API_VERSION });

  const params = (request: ModelRequest, task: StructuredTask) => ({
    model,
    max_tokens: MAX_TOKENS[task.stage],
    system: [{ type: "text", text: task.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: request.prompt }],
    output_config: { effort: EFFORT[task.stage], format: { type: "json_schema", schema: task.schema } },
  });

  /** Cache reads are counted as plain input, a slight overestimate, and cache writes with their surcharge. */
  const usageOf = (message: Message, discount: number): LlmUsage => {
    const { input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens } = message.usage;
    const input = input_tokens + (cache_creation_input_tokens ?? 0) + (cache_read_input_tokens ?? 0);
    const usage = usageCost(model, price, input, output_tokens, discount);
    const surcharge = (cache_creation_input_tokens ?? 0) * (CACHE_WRITE_PRICE - 1) * (price.input / 1_000_000) * discount;
    return { ...usage, costUsd: usage.costUsd + surcharge };
  };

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

  const oneByOne: StructuredCall = (requests, task) =>
    callEach(requests, concurrency, async (request) => {
      const message = await callJson<Message>(transport, {
        method: "POST",
        url: `${API}/messages`,
        headers: headers(),
        body: params(request, task),
      });
      const usage = usageOf(message, 1);
      return { answer: answerOf(message, request.key, usage), usage };
    });

  /**
   * GETs from a batch already sent, waiting out a network or provider failure: the batch goes on and is
   * paid for anyway, so giving up would lose its answers. Any other error status throws.
   */
  const getPatiently = async (url: string): Promise<string> => {
    const request = { method: "GET", url, headers: headers() } as const;
    for (let failures = 0; ; failures++) {
      try {
        const response = await transport(request);
        if (response.status < 400) return response.body;
        throw new LlmApiError(request, response.status, response.body);
      } catch (error) {
        const passing = !(error instanceof LlmApiError) || isTransient(error.status);
        if (!passing || failures >= MAX_BATCH_GET_FAILURES) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  };

  /**
   * Sends the requests as one Message Batch, or takes up the one that already carries them, waits for it and
   * returns each one's result, in their order. `billed` says an earlier run already reported its cost.
   */
  const runBatch = async (requests: ModelRequest[], task: StructuredTask) => {
    const body = { requests: requests.map((request, i) => ({ custom_id: `p${i}`, params: params(request, task) })) };
    const hash = createHash("sha256").update(JSON.stringify(body)).digest("hex");
    const sent = await journal.find(hash);
    let current: Batch;
    if (sent) {
      current = JSON.parse(await getPatiently(`${API}/messages/batches/${sent.batchId}`)) as Batch;
    } else {
      current = await callJson<Batch>(transport, { method: "POST", url: `${API}/messages/batches`, headers: headers(), body });
      await journal.save(hash, current.id);
    }
    while (current.processing_status !== "ended") {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      current = JSON.parse(await getPatiently(`${API}/messages/batches/${current.id}`)) as Batch;
    }
    const lines = await getPatiently(current.results_url ?? `${API}/messages/batches/${current.id}/results`);
    // Results come in any order: they are matched back by custom_id.
    const results = new Map<string, BatchResult["result"]>();
    for (const line of lines.split("\n").filter((l) => l.trim() !== "")) {
      const { custom_id, result } = JSON.parse(line) as BatchResult;
      results.set(custom_id, result);
    }
    // A batch where nothing succeeded has nothing to reuse: the same requests must go in a new one.
    if ([...results.values()].some(({ type }) => type === "succeeded")) await journal.markBilled(hash);
    else await journal.forget(hash);
    return { results: requests.map((_, i) => results.get(`p${i}`)), billed: sent?.billed ?? false };
  };

  /**
   * One Message Batch for all the requests. The ones that errored or expired, which are not billed, go again
   * in a new batch, up to `BATCH_ATTEMPTS` in all; one the API rejects as invalid would fail again, so it is
   * that request's failure. If some never succeed the stage fails, keeping what the others cost; running it
   * again reads their answers from the journal's batches, already billed.
   */
  const batched: StructuredCall = async (requests, task) => {
    const usage: LlmUsage[] = [];
    const answers = new Map<ModelRequest, Record<string, unknown> | CallFailure>();
    let waiting = requests;
    for (let attempt = 0; attempt < BATCH_ATTEMPTS && waiting.length > 0; attempt++) {
      let results: (BatchResult["result"] | undefined)[];
      let billed: boolean;
      try {
        ({ results, billed } = await runBatch(waiting, task));
      } catch (error) {
        throw new LlmStageError(error instanceof Error ? error.message : String(error), usage, { cause: error });
      }
      for (const [i, request] of waiting.entries()) {
        const result = results[i];
        if (result?.type === "succeeded") {
          const cost = usageOf(result.message, BATCH_DISCOUNT);
          if (!billed) usage.push(cost);
          try {
            answers.set(request, answerOf(result.message, request.key, cost));
          } catch (error) {
            if (!(error instanceof LlmUnusableAnswer)) throw error;
            answers.set(request, callFailure(error.message));
          }
        } else if (result?.type === "errored" && result.error?.error?.type === "invalid_request_error") {
          answers.set(request, callFailure(`${model} rejected the request for ${request.key}: ${result.error.error.message}`));
        }
      }
      waiting = waiting.filter((request) => !answers.has(request));
    }
    if (waiting.length > 0) {
      throw new LlmStageError(`${BATCH_ATTEMPTS} batches did not succeed for ${waiting.map((r) => r.key).join(", ")}.`, usage);
    }
    return { answers: requests.map((request) => answers.get(request)!), usage };
  };

  return structuredStages(`anthropic/${model}${batch ? "+batch" : ""}`, batch ? batched : oneByOne, (texts, stage) =>
    maxCallCost(price, texts, MAX_TOKENS[stage], batch ? BATCH_DISCOUNT : 1),
  );
}
