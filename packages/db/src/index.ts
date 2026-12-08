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

export async function migrate(db: Db): Promise<void> {
  await drizzleMigrate(db, { migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
}
