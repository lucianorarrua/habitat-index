import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { DestinoDeExportacion } from "../application/puertos.ts";

/** Escribe `<directorio>/<slug>/hechos.json`. */
export function destinoEnArchivos(directorio: () => string): DestinoDeExportacion {
  return {
    async escribirHechos(slug, contenido) {
      const carpeta = join(directorio(), slug);
      await mkdir(carpeta, { recursive: true });
      await writeFile(join(carpeta, "hechos.json"), `${JSON.stringify(contenido, null, 2)}\n`);
    },
  };
}
