/** How every request identifies itself: Aire and Uno reject clients that do not look like a browser. */
export const USER_AGENT = "Mozilla/5.0 (compatible; habitat-index/0.1)";

export type HttpResponse = {
  status: number;
  /** Final URL, after redirects. */
  url: string;
  body: Buffer;
};

/** The pipeline's only door to the web, shared by every adapter that reads a Source. */
export interface HttpClient {
  get(url: string): Promise<HttpResponse>;
}

export class HttpError extends Error {
  readonly url: string;
  readonly status: number;

  constructor(url: string, status: number) {
    super(`GET ${url} answered ${status}`);
    this.url = url;
    this.status = status;
  }
}

/**
 * HTTP client over `fetch` that sends the project's User-Agent and waits at least `minIntervalMs`
 * between two requests to the same host, so walking a site never hammers it.
 */
export function fetchHttpClient({ minIntervalMs = 1000, timeoutMs = 30_000 } = {}): HttpClient {
  const nextSlot = new Map<string, number>();

  async function waitTurn(host: string) {
    const now = Date.now();
    const slot = Math.max(now, nextSlot.get(host) ?? 0);
    nextSlot.set(host, slot + minIntervalMs);
    if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
  }

  return {
    async get(url) {
      await waitTurn(new URL(url).host);
      const response = await fetch(url, {
        headers: { "user-agent": USER_AGENT },
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });
      return { status: response.status, url: response.url || url, body: Buffer.from(await response.arrayBuffer()) };
    },
  };
}
