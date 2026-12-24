import { fileURLToPath } from "node:url";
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
 * Runs `work` unless another process, or this one, is already running some under the same name; `ran` says
 * whether it did. The name is a Postgres advisory lock held by a connection reserved for as long as the work
 * lasts, so the lock goes with its process however that ends.
 */
export async function runExclusively<T>(db: Db, name: string, work: () => Promise<T>): Promise<{ ran: true; result: T } | { ran: false }> {
  const connection = await db.$client.reserve();
  try {
    const [lock] = await connection<{ taken: boolean }[]>`SELECT pg_try_advisory_lock(hashtextextended(${name}, 0)) AS taken`;
    if (!lock?.taken) return { ran: false };
    try {
      return { ran: true, result: await work() };
    } finally {
      await connection`SELECT pg_advisory_unlock(hashtextextended(${name}, 0))`;
    }
  } finally {
    connection.release();
  }
}

export async function migrate(db: Db): Promise<void> {
  await drizzleMigrate(db, { migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
}
