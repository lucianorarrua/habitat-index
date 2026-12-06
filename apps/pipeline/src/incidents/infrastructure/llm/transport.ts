/** A request to a model provider's HTTP API. */
export type LlmRequest = { method: "GET" | "POST"; url: string; headers: Record<string, string>; body?: unknown };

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

/** The model declined to answer, or ran out of tokens: its output cannot be trusted. */
export class LlmUnusableAnswer extends Error {}

/** Sends the request and parses the JSON answer; an error status throws, so the job fails and is retried. */
export async function callJson<T>(transport: LlmTransport, request: LlmRequest): Promise<T> {
  const response = await transport(request);
  if (response.status >= 400) throw new LlmApiError(request, response.status, response.body);
  return JSON.parse(response.body) as T;
}

const RETRIABLE = new Set([408, 429, 500, 502, 503, 504, 529]);

/**
 * Transport over `fetch`. Rate limits and overloads are retried with exponential backoff, honoring
 * `retry-after`; other errors are returned for the adapter to throw.
 */
export function fetchLlmTransport({ timeoutMs = 120_000, retries = 4 } = {}): LlmTransport {
  return async function send({ method, url, headers, body }) {
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(url, {
        method,
        headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();
      if (!RETRIABLE.has(response.status) || attempt >= retries) return { status: response.status, body: text };
      const retryAfter = Number(response.headers.get("retry-after"));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2 ** attempt * 1000;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  };
}

/** Runs `task` over the items with at most `limit` at a time, keeping their order. */
export async function mapConcurrently<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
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

/** An API key from the environment, read when a call needs it, so commands that do not use the provider run without it. */
export function requireKey(name: string): string {
  const key = process.env[name];
  if (!key) throw new Error(`${name} is missing: set it in .env.local in the repo root.`);
  return key;
}
