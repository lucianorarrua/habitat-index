import type { HttpClient } from "../src/http/http-client.ts";

type Answer = { status: number; body: Buffer };

/** What Georef and Photon answer when they know no such place. */
export const NO_SUCH_PLACE: Answer = { status: 200, body: Buffer.from(JSON.stringify({ total: 0, features: [] })) };

/**
 * In-memory web: serves the responses a test registers, gives the rest `unserved` (a 404, unless told otherwise) and
 * records every URL requested, so no test goes out to the internet.
 */
export function fakeHttp({ unserved = { status: 404, body: Buffer.from("") } }: { unserved?: Answer } = {}) {
  const routes = new Map<string, Answer>();
  const requests: string[] = [];

  const client: HttpClient = {
    async get(url) {
      requests.push(url);
      const route = routes.get(url) ?? unserved;
      return { status: route.status, url, body: route.body };
    },
  };

  return {
    client,
    requests,
    serve(url: string, body: string | Buffer, status = 200) {
      routes.set(url, { status, body: typeof body === "string" ? Buffer.from(body) : body });
    },
    reset() {
      routes.clear();
      requests.length = 0;
    },
  };
}

export type FakeHttp = ReturnType<typeof fakeHttp>;

export type FakeRssItem = { url: string; title: string; publishedAt: string };

/** A minimal RSS 2.0 document with the given items. */
export function rss(items: FakeRssItem[]): string {
  const entries = items
    .map(
      ({ url, title, publishedAt }) =>
        `<item><title>${title}</title><link>${url}</link><guid>${url}</guid><pubDate>${new Date(publishedAt).toUTCString()}</pubDate></item>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Fake</title>${entries}</channel></rss>`;
}

/** A minimal HTML page for a Publication, optionally declaring its canonical URL. */
export function page(title: string, canonical?: string): string {
  const link = canonical ? `<link rel="canonical" href="${canonical}">` : "";
  return `<!doctype html><html><head><title>${title}</title>${link}</head><body><p>${title}</p></body></html>`;
}
