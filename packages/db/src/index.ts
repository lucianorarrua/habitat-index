import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema.ts";

export * as schema from "./schema.ts";
export { sql } from "drizzle-orm";

export type Db = ReturnType<typeof conectar>["db"];

export function conectar(url: string) {
  const client = postgres(url, { max: 5, onnotice: () => {} });
  return { db: drizzle(client, { schema }), cerrar: () => client.end() };
}

export async function migrar(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
}
