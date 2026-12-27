import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate as drizzleMigrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema.ts";

export * as schema from "./schema.ts";
export { type SQL, sql } from "drizzle-orm";

export type Db = ReturnType<typeof connect>["db"];

export function connect(url: string) {
  const client = postgres(url, { max: 5, onnotice: () => {} });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}

/**
 * A lock that one piece of work at a time holds, in this process or any other, for each name. It is a Postgres
 * advisory lock held by a connection reserved for as long as the work lasts, so it goes with its process
 * however that ends, and also when that connection drops while the work goes on.
 */
export function exclusiveLock(db: Db, name: string) {
  let holder: Awaited<ReturnType<Db["$client"]["reserve"]>> | undefined;
  return {
    /** Runs `work` unless some is already running under this name; `ran` says whether it did. */
    async run<T>(work: () => Promise<T>): Promise<{ ran: true; result: T } | { ran: false }> {
      const connection = await db.$client.reserve();
      try {
        const [lock] = await connection<{ taken: boolean }[]>`SELECT pg_try_advisory_lock(hashtextextended(${name}, 0)) AS taken`;
        if (!lock?.taken) return { ran: false };
        holder = connection;
        try {
          return { ran: true, result: await work() };
        } finally {
          holder = undefined;
          // It fails only when the connection dropped, and the lock with it: the work's own outcome stands.
          await connection`SELECT pg_advisory_unlock(hashtextextended(${name}, 0))`.catch(() => {});
        }
      } finally {
        connection.release();
      }
    },

    /** Whether the work running here still holds the lock. It never takes a lost one again: others may have run meanwhile. */
    async isHeld(): Promise<boolean> {
      if (!holder) return false;
      try {
        const [lock] = await holder<{ held: boolean }[]>`
          SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND granted AND pid = pg_backend_pid()) AS held`;
        return lock?.held ?? false;
      } catch {
        return false;
      }
    },
  };
}

/**
 * Reserves the next moment to send a request to `host`, at least `minIntervalMs` after the last one that anybody using
 * this database reserved, and tells how many milliseconds are left until it. Postgres locks the host's row only while it
 * is updated, so a process that dies holds nobody back.
 */
export async function reserveRequestSlot(db: Db, host: string, minIntervalMs: number): Promise<number> {
  const { reservedFor } = schema.requestSlots;
  const [slot] = await db
    .insert(schema.requestSlots)
    .values({ host, reservedFor: sql`clock_timestamp()` })
    .onConflictDoUpdate({
      target: schema.requestSlots.host,
      // The database's clock rules. A moment far ahead of it was reserved before the clock was set back: it counts for nothing.
      set: {
        reservedFor: sql`CASE
          WHEN ${reservedFor} > clock_timestamp() + interval '1 minute' THEN clock_timestamp()
          ELSE greatest(clock_timestamp(), ${reservedFor} + ${minIntervalMs}::float8 * interval '1 millisecond')
        END`,
      },
    })
    .returning({ waitMs: sql<number>`(extract(epoch FROM ${reservedFor} - clock_timestamp()) * 1000)::float8` });
  return Math.max(0, Math.ceil(slot!.waitMs));
}

export async function migrate(db: Db): Promise<void> {
  await drizzleMigrate(db, { migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
}
