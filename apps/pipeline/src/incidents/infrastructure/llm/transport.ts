import { type CallFailure, callFailure, LlmStageError, type LlmUsage, type RecordSpend, type StageResult } from "../../domain/ports.ts";

/** A request to a model provider's HTTP API. */
export type LlmRequest = {
  method: "GET" | "POST";
  url: string;
  headers: Record<string, string>;
  body?: unknown;
  /** It creates something paid for each time it arrives: it is sent again only when the API surely refused it. */
  unrepeatable?: boolean;
};

export type LlmResponse = { status: number; body: string };

/**
 * How the provider adapters reach their APIs: plain HTTP with JSON, no SDK, so swapping a provider
 * means swapping an adapter. Tests pass a fake that answers with recorded responses.
 */
export type LlmTransport = (request: LlmRequest) => Promise<LlmResponse>;

export class LlmApiError extends Error {
  readonly status: number;

  constructor(request: LlmRequest, status: number, body: string) {
    super(`${request.method} ${request.url} answered ${status}: ${body.slice(0, 500)}`);
    this.status = status;
  }
}

/** The model declined to answer, or ran out of tokens: its output cannot be trusted. `usage` is what the call cost. */
export class LlmUnusableAnswer extends Error {
  readonly usage: LlmUsage | undefined;

  constructor(message: string, usage?: LlmUsage) {
    super(message);
    this.usage = usage;
  }
}

/** Something that would stop every other call too (a usage limit, the wrong model), so none is made after it. `usage` is what the call used. */
export class LlmHalt extends Error {
  readonly usage: LlmUsage | undefined;

  constructor(message: string, usage?: LlmUsage, options?: ErrorOptions) {
    super(message, options);
    this.usage = usage;
  }
}

/** Sends the request and parses the JSON answer; an error status throws, so the job fails and is retried. */
export async function callJson<T>(transport: LlmTransport, request: LlmRequest): Promise<T> {
  const response = await transport(request);
  if (response.status >= 400) throw new LlmApiError(request, response.status, response.body);
  return JSON.parse(response.body) as T;
}

const RETRIABLE = new Set([408, 429, 500, 502, 503, 504, 529]);

/** Whether an error status may go away by itself: a timeout, a rate limit, an overload or an outage. */
export const isTransient = (status: number) => RETRIABLE.has(status);

/** The API was too busy to take the request in, so nothing came of it. */
const REFUSED_BUSY = new Set([429, 529]);

/** Whether an error status proves that nothing came of the request. A timeout (408) or a server error does not. */
export const refusedUnprocessed = (status: number) => REFUSED_BUSY.has(status) || (status >= 400 && status < 500 && status !== 408);

/**
 * Statuses that reject one request for what it carries (malformed, too large, unprocessable): the same
 * Publication fails again on a retry, while the others go through. Any other error status (a wrong key,
 * a missing model, an outage that outlived the retries) concerns every call, so it fails the stage.
 */
const REJECTS_REQUEST = new Set([400, 413, 422]);

/**
 * Transport over `fetch`. Rate limits and overloads are retried with exponential backoff, honoring
 * `retry-after`; other errors are returned for the adapter to throw. An `unrepeatable` request is retried
 * only when the API was too busy to take it.
 */
export function fetchLlmTransport({ timeoutMs = 120_000, retries = 4 } = {}): LlmTransport {
  return async function send({ method, url, headers, body, unrepeatable }) {
    const retriable = unrepeatable ? REFUSED_BUSY : RETRIABLE;
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(url, {
        method,
        headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();
      if (!retriable.has(response.status) || attempt >= retries) return { status: response.status, body: text };
      const retryAfter = Number(response.headers.get("retry-after"));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2 ** attempt * 1000;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  };
}

/** Runs `task` over the items with at most `limit` at a time, keeping their order. */
async function mapConcurrently<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

type Settled<A> = ({ answer: A | CallFailure } | { error: unknown }) & { usage?: LlmUsage };

/**
 * Makes one call per item, at most `concurrency` at a time, and gathers a stage's result. An unusable
 * answer, or a request the API rejects for its content (400, 413, 422), becomes that item's failure, so
 * the calls already paid for are kept; any other error (the provider is down, the key is wrong) waits
 * for the other calls and then throws an `LlmStageError` carrying what they cost. With `record`, each call's cost
 * is handed to it as soon as the call answers instead of gathered. After an `LlmHalt`, or a cost that cannot be
 * recorded, no other call is made. With `firstAlone`, the others wait to see whether the first one halts.
 */
export async function callEach<T, A>(
  items: T[],
  { concurrency, record, firstAlone = false }: { concurrency: number; record?: RecordSpend; firstAlone?: boolean },
  call: (item: T) => Promise<{ answer: A; usage: LlmUsage }>,
): Promise<StageResult<A>> {
  let stopped: { error: Error } | undefined;
  const settle = async (item: T): Promise<Settled<A>> => {
    try {
      return await call(item);
    } catch (error) {
      if (error instanceof LlmUnusableAnswer) return { answer: callFailure(error.message), usage: error.usage };
      if (error instanceof LlmApiError && REJECTS_REQUEST.has(error.status)) return { answer: callFailure(error.message) };
      if (error instanceof LlmHalt) {
        stopped ??= { error };
        return { error, usage: error.usage };
      }
      return { error };
    }
  };
  const settleAndRecord = async (item: T): Promise<Settled<A>> => {
    if (stopped) return stopped;
    const outcome = await settle(item);
    const { usage, ...rest } = outcome;
    if (!record || !usage) return outcome;
    const { model, costUsd } = usage;
    try {
      await record(usage);
    } catch (cause) {
      stopped = { error: new Error(`A call to ${model} cost ${costUsd} USD, which could not be recorded, so no more were made.`, { cause }) };
      return stopped;
    }
    return rest;
  };
  const alone = firstAlone ? 1 : 0;
  const settled = [
    ...(await mapConcurrently(items.slice(0, alone), 1, settleAndRecord)),
    ...(await mapConcurrently(items.slice(alone), concurrency, settleAndRecord)),
  ];
  const usage = settled.flatMap((s) => ("usage" in s && s.usage ? [s.usage] : []));
  const broken = stopped ?? settled.find((s): s is { error: unknown } => "error" in s);
  if (broken) {
    const message = broken.error instanceof Error ? broken.error.message : String(broken.error);
    throw new LlmStageError(message, usage, { cause: broken.error });
  }
  return { answers: settled.map((s) => (s as { answer: A | CallFailure }).answer), usage };
}

/** An API key from the environment, read when a call needs it, so commands that do not use the provider run without it. */
export function requireKey(name: string): string {
  const key = process.env[name];
  if (!key) throw new Error(`${name} is missing: set it in .env.local in the repo root.`);
  return key;
}
