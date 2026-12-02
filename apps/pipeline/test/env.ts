import { fileURLToPath } from "node:url";

/**
 * URL of the test PostGIS. `loadEnvFile` does not override variables that are already set, so the files
 * load from the most specific to the most general: the environment (CI), `.env.local`, `.env` and
 * finally `.env.example`.
 */
export function testDatabaseUrl(): string {
  for (const file of [".env.local", ".env", ".env.example"]) {
    try {
      process.loadEnvFile(fileURLToPath(new URL(`../../../${file}`, import.meta.url)));
    } catch {
      // The file does not exist: move on to the next one.
    }
  }
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is missing. Start the database with `docker compose --profile test up -d`.");
  return url;
}
