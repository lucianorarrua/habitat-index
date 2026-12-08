import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fetchHttpClient } from "../../src/http/http-client.ts";

/** A local server stands in for a Source, so the client is tested without going out to the internet. */
describe("HTTP client contract", () => {
  const received: IncomingHttpHeaders[] = [];
  const server = createServer((request, response) => {
    received.push(request.headers);
    if (request.url === "/moved") {
      response.writeHead(301, { location: "/nota" }).end();
      return;
    }
    response.writeHead(200, { "content-type": "text/html" }).end("<p>nota</p>");
  });
  let base: string;

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it("identifies itself as Mozilla/5.0 (compatible; habitat-index/0.1)", async () => {
    await fetchHttpClient({ minIntervalMs: 0 }).get(`${base}/nota`);

    expect(received.at(-1)?.["user-agent"]).toBe("Mozilla/5.0 (compatible; habitat-index/0.1; +https://github.com/lucianorarrua/habitat-index)");
  });

  it("follows redirects and reports the final URL and the body", async () => {
    const response = await fetchHttpClient({ minIntervalMs: 0 }).get(`${base}/moved`);

    expect(response).toEqual({ status: 200, url: `${base}/nota`, body: Buffer.from("<p>nota</p>") });
  });

  it("spaces out the requests to the same host", async () => {
    const client = fetchHttpClient({ minIntervalMs: 150 });
    const start = performance.now();

    await Promise.all([client.get(`${base}/nota`), client.get(`${base}/nota`), client.get(`${base}/nota`)]);

    expect(performance.now() - start).toBeGreaterThanOrEqual(290);
  });
});
