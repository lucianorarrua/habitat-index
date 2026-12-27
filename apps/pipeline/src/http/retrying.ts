import { setTimeout as sleep } from "node:timers/promises";
import type { HttpClient } from "./http-client.ts";

const isPassing = (status: number) => status === 429 || status >= 500;

/**
 * An HTTP client that asks again when the network fails or the site answers a passing error (429 or 5xx), waiting longer
 * each time. After the last attempt it gives what it got. For a command with no job queue to retry it.
 */
export function retrying(http: HttpClient, { waitsMs = [5_000, 20_000] } = {}): HttpClient {
  return {
    async get(url) {
      for (const waitMs of waitsMs) {
        const response = await http.get(url).catch(() => undefined);
        if (response && !isPassing(response.status)) return response;
        await sleep(waitMs);
      }
      return http.get(url);
    },
  };
}
