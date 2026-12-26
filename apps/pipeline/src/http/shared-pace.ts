import { setTimeout as sleep } from "node:timers/promises";
import { type Db, reserveRequestSlot } from "@habitat/db";
import type { HttpClient } from "./http-client.ts";

/**
 * An HTTP client that waits at least `minIntervalMs` between two requests to the same host, counting those of every
 * process that uses this database. By default a bit over a second, so that the network never brings two closer than one.
 */
export function sharedPace(db: Db, http: HttpClient, { minIntervalMs = 1100 } = {}): HttpClient {
  return {
    async get(url) {
      await sleep(await reserveRequestSlot(db, new URL(url).host, minIntervalMs));
      return http.get(url);
    },
  };
}
