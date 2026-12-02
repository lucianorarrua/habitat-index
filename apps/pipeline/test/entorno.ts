import { fileURLToPath } from "node:url";

export function urlBaseDeTest(): string {
  try {
    process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
  } catch {
    // Sin .env: se usa la variable del entorno.
  }
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Falta TEST_DATABASE_URL. Levantá la base con `docker compose --profile test up -d`.");
  return url;
}
