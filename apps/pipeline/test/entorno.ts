import { fileURLToPath } from "node:url";

/**
 * URL del PostGIS de test. `loadEnvFile` no pisa variables ya definidas, así que se carga del
 * más específico al más general: el entorno (CI), `.env.local`, `.env` y por último `.env.example`.
 */
export function urlBaseDeTest(): string {
  for (const archivo of [".env.local", ".env", ".env.example"]) {
    try {
      process.loadEnvFile(fileURLToPath(new URL(`../../../${archivo}`, import.meta.url)));
    } catch {
      // El archivo no existe: sigue con el siguiente.
    }
  }
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Falta TEST_DATABASE_URL. Levantá la base con `docker compose --profile test up -d`.");
  return url;
}
