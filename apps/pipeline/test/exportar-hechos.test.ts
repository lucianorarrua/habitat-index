import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportacionHechosSchema, type TipoDeDelito } from "@habitat/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { GRAN_SANTA_FE } from "../src/nucleos/index.ts";
import { usarPipeline } from "./harness.ts";

let destino: string;
const pipeline = usarPipeline({ destinoDeExportacion: () => destino });

beforeEach(async () => {
  destino = await mkdtemp(join(tmpdir(), "habitat-export-"));
  await pipeline.cargarNucleo(GRAN_SANTA_FE);
});

async function leerExportacion(slug: string) {
  return exportacionHechosSchema.parse(JSON.parse(await readFile(join(destino, slug, "hechos.json"), "utf8")));
}

describe("exportar Hechos de un Núcleo urbano", () => {
  it("escribe un archivo válido con los Hechos que caen dentro del núcleo", async () => {
    await pipeline.registrarHecho({ tipo: "robo_con_arma", fecha: "2025-09-23", ubicacion: { longitud: -60.7, latitud: -31.633 } });
    await pipeline.registrarHecho({ tipo: "homicidio", fecha: "2025-09-24", ubicacion: { longitud: -60.523, latitud: -31.732 } });

    await pipeline.exportarHechos("gran-santa-fe");

    const exportacion = await leerExportacion("gran-santa-fe");
    expect(exportacion.nucleo).toBe("gran-santa-fe");
    expect(exportacion.hechos).toEqual([
      { id: expect.any(String), tipo: "robo_con_arma", fecha: "2025-09-23", coordenadas: [-60.7, -31.633] },
    ]);
  });

  it("falla y no escribe nada si el archivo no cumple el esquema compartido", async () => {
    await pipeline.registrarHecho({
      tipo: "tipo_inexistente" as TipoDeDelito,
      fecha: "2025-09-23",
      ubicacion: { longitud: -60.7, latitud: -31.633 },
    });

    await expect(pipeline.exportarHechos("gran-santa-fe")).rejects.toThrow(/esquema/);
    expect(await readdir(destino)).toEqual([]);
  });
});
