import { setTimeout as sleep } from "node:timers/promises";
import { type Db, sql } from "@habitat/db";
import type { HttpClient } from "./http-client.ts";

/**
 * An HTTP client that waits at least `minIntervalMs` between two requests to the same host, counting those of every
 * process that uses this database: each request reserves the next free moment in a row that Postgres locks while it is
 * updated. Nothing stays locked while it waits or asks, so a process that dies holds nobody back.
 */
export function sharedPace(db: Db, http: HttpClient, { minIntervalMs = 1000 } = {}): HttpClient {
  return {
    async get(url) {
      // The database's clock rules. A moment far ahead of it was reserved before the clock was set back: it counts for nothing.
      const [slot] = await db.execute<{ wait_ms: number }>(sql`
        INSERT INTO request_slot AS slot (host, reserved_for) VALUES (${new URL(url).host}, clock_timestamp())
        ON CONFLICT (host) DO UPDATE SET reserved_for = CASE
          WHEN slot.reserved_for > clock_timestamp() + interval '1 minute' THEN clock_timestamp()
          ELSE greatest(clock_timestamp(), slot.reserved_for + ${minIntervalMs}::float8 * interval '1 millisecond')
        END
        RETURNING (extract(epoch FROM reserved_for - clock_timestamp()) * 1000)::float8 AS wait_ms`);
      if (slot!.wait_ms > 0) await sleep(Math.ceil(slot!.wait_ms));
      return http.get(url);
    },
  };
}
