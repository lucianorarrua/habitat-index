import { tmpdir } from "node:os";
import { conectar, sql } from "@habitat/db";
import { afterAll, beforeEach } from "vitest";
import { crearPipeline, type OpcionesDelPipeline } from "../src/composicion.ts";
import { urlBaseDeTest } from "./entorno.ts";

/**
 * Harness de casos de uso: el pipeline armado con sus adaptadores reales contra PostGIS,
 * con la base vacía antes de cada test.
 */
export function usarPipeline({ destinoDeExportacion = tmpdir }: { destinoDeExportacion?: () => string } = {}) {
  const { db, cerrar } = conectar(urlBaseDeTest());
  const opciones: OpcionesDelPipeline = { directorioDeExportacion: destinoDeExportacion };
  const pipeline = crearPipeline(db, opciones);

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE hecho, nucleo_urbano`);
  });
  afterAll(cerrar);

  return pipeline;
}
