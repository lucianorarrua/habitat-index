import type { Db } from "@habitat/db";
import { destinoEnArchivos, exportarHechos, hayHechos, registrarHecho, repositorioDeHechosDrizzle } from "./hechos/index.ts";
import { cargarNucleo, perteneceAlNucleo, repositorioDeNucleosDrizzle } from "./nucleos/index.ts";

export type OpcionesDelPipeline = {
  /** Carpeta donde se escriben las exportaciones estáticas; se resuelve en cada escritura. */
  directorioDeExportacion: () => string;
};

/** Único punto donde se inyectan los adaptadores en los casos de uso. */
export function crearPipeline(db: Db, { directorioDeExportacion }: OpcionesDelPipeline) {
  const nucleos = repositorioDeNucleosDrizzle(db);
  const hechos = repositorioDeHechosDrizzle(db);
  return {
    cargarNucleo: cargarNucleo(nucleos),
    perteneceAlNucleo: perteneceAlNucleo(nucleos),
    registrarHecho: registrarHecho(hechos),
    hayHechos: hayHechos(hechos),
    exportarHechos: exportarHechos(hechos, destinoEnArchivos(directorioDeExportacion)),
  };
}

export type Pipeline = ReturnType<typeof crearPipeline>;
