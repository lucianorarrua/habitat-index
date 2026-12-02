import { describe, expect, it } from "vitest";
import { GRAN_SANTA_FE } from "../src/nucleos/index.ts";
import { usarPipeline } from "./harness.ts";

const pipeline = usarPipeline();

describe("Núcleo Gran Santa Fe", () => {
  it.each([
    ["el centro de Santa Fe", -60.7, -31.633],
    ["Colastiné", -60.6, -31.64],
    ["La Guardia", -60.645, -31.655],
    ["Alto Verde", -60.675, -31.665],
    ["Santo Tomé", -60.765, -31.665],
  ])("contiene %s", async (_lugar, longitud, latitud) => {
    await pipeline.cargarNucleo(GRAN_SANTA_FE);

    expect(await pipeline.perteneceAlNucleo("gran-santa-fe", { longitud, latitud })).toBe(true);
  });

  it.each([
    ["Recreo", -60.733, -31.492],
    ["Paraná", -60.523, -31.732],
  ])("deja afuera %s", async (_lugar, longitud, latitud) => {
    await pipeline.cargarNucleo(GRAN_SANTA_FE);

    expect(await pipeline.perteneceAlNucleo("gran-santa-fe", { longitud, latitud })).toBe(false);
  });

  it("cargar el núcleo dos veces lo reemplaza en vez de duplicarlo", async () => {
    await pipeline.cargarNucleo(GRAN_SANTA_FE);
    await pipeline.cargarNucleo(GRAN_SANTA_FE);

    expect(await pipeline.perteneceAlNucleo("gran-santa-fe", { longitud: -60.7, latitud: -31.633 })).toBe(true);
  });

  it("un núcleo que no existe no contiene ningún punto", async () => {
    expect(await pipeline.perteneceAlNucleo("rosario", { longitud: -60.7, latitud: -31.633 })).toBe(false);
  });
});
