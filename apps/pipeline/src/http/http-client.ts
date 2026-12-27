/**
 * How every request identifies itself: Aire and Uno reject clients that do not look like a browser, and
 * the project's URL tells a site's operators who is asking.
 */
export const USER_AGENT = "Mozilla/5.0 (compatible; habitat-index/0.1; +https://github.com/lucianorarrua/habitat-index)";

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

/** GETs a URL that must exist: an error status throws, so the job fails and pg-boss retries it. */
export async function getOk(http: HttpClient, url: string): Promise<HttpResponse> {
  const response = await http.get(url);
  if (response.status >= 400) throw new HttpError(url, response.status);
  return response;
}

/** The client errors about the query itself; the rest are of the service, such as refusing this machine (403) or not being there (404). */
const ABOUT_THE_QUERY = new Set([400, 414, 422]);

/**
 * Whether the service rejected the query itself, so that asking it again gives the same. The services explain it in JSON:
 * a page with that status is somebody else's, such as a proxy, and says nothing of the query.
 */
export function isRejection({ status, body }: Pick<HttpResponse, "status" | "body">): boolean {
  if (!ABOUT_THE_QUERY.has(status)) return false;
  try {
    JSON.parse(body.toString("utf8"));
    return true;
  } catch {
    return false;
  }
}

/**
 * GETs a URL that a service may reject for good, as a geocoder does with a query it cannot parse: such
 * an answer gives `null`, as "not found" would; any other error status throws, as with `getOk`.
 */
export async function getUnlessRejected(http: HttpClient, url: string): Promise<HttpResponse | null> {
  const response = await http.get(url);
  if (isRejection(response)) return null;
  if (response.status >= 400) throw new HttpError(url, response.status);
  return response;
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
