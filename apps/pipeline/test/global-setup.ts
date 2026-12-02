import { conectar, migrar } from "@habitat/db";
import { urlBaseDeTest } from "./entorno.ts";

/** Aplica las migraciones una vez sobre el Postgres con PostGIS del perfil `test` de docker-compose. */
export default async function setup() {
  const { db, cerrar } = conectar(urlBaseDeTest());
  try {
    await migrar(db);
  } finally {
    await cerrar();
  }
}
