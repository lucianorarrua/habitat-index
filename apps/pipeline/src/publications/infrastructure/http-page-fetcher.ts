import { getOk, type HttpClient } from "../../http/http-client.ts";
import type { PageFetcher } from "../domain/ports.ts";

/** Fetches a page over HTTP as UTF-8 text; an error status fails, so the job retries it later. */
export function httpPageFetcher(http: HttpClient): PageFetcher {
  return {
    async fetch(url) {
      const response = await getOk(http, url);
      return { url: response.url, content: response.body.toString("utf8") };
    },
  };
}
