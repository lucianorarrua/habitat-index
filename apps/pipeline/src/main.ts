import { fileURLToPath } from "node:url";
import { conectar, migrar, sql } from "@habitat/db";
import { crearPipeline } from "./composicion.ts";
import { GRAN_SANTA_FE } from "./nucleos/index.ts";

const DIRECTORIO_DE_EXPORTACION = fileURLToPath(new URL("../../web/public/data", import.meta.url));

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Falta DATABASE_URL (ver .env en el root).");

const { db, cerrar } = conectar(url);
const pipeline = crearPipeline(db, { directorioDeExportacion: () => DIRECTORIO_DE_EXPORTACION });

const comandos: Record<string, () => Promise<void>> = {
  migrar: () => migrar(db),
  /** Carga el Núcleo Gran Santa Fe y, si no hay Hechos, siembra uno en el centro de Santa Fe. */
  async sembrar() {
    await pipeline.cargarNucleo(GRAN_SANTA_FE);
    const [{ cantidad } = { cantidad: 0 }] = await db.execute<{ cantidad: number }>(
      sql`SELECT count(*)::int AS cantidad FROM hecho`,
    );
    if (cantidad === 0) {
      await pipeline.registrarHecho({
        tipo: "robo_con_arma",
        fecha: "2025-09-23",
        ubicacion: { longitud: -60.7077, latitud: -31.6403 },
      });
    }
  },
  async exportar() {
    const { hechos } = await pipeline.exportarHechos(GRAN_SANTA_FE.slug);
    console.log(`Exportados ${hechos.length} Hechos de ${GRAN_SANTA_FE.slug} en ${DIRECTORIO_DE_EXPORTACION}`);
  },
  async preparar() {
    await comandos.migrar!();
    await comandos.sembrar!();
    await comandos.exportar!();
  },
};

const nombre = process.argv[2] ?? "";
const comando = comandos[nombre];
try {
  if (!comando) throw new Error(`Comando desconocido "${nombre}". Opciones: ${Object.keys(comandos).join(", ")}`);
  await comando();
} finally {
  await cerrar();
}
