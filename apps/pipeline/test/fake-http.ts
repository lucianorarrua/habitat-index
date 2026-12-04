import type { HttpClient } from "../src/http/http-client.ts";

/**
 * In-memory web: serves the responses a test registers, answers 404 to the rest and records every
 * URL requested, so no test goes out to the internet.
 */
export function fakeHttp() {
  const routes = new Map<string, { status: number; body: Buffer }>();
  const requests: string[] = [];

  const client: HttpClient = {
    async get(url) {
      requests.push(url);
      const route = routes.get(url) ?? { status: 404, body: Buffer.from("") };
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
