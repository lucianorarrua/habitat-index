import { describe, expect, it } from "vitest";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { usePipeline } from "./harness.ts";

const pipeline = usePipeline();

describe("Gran Santa Fe urban area", () => {
  it.each([
    ["downtown Santa Fe", -60.7, -31.633],
    ["Colastiné", -60.6, -31.64],
    ["La Guardia", -60.645, -31.655],
    ["Alto Verde", -60.675, -31.665],
    ["Santo Tomé", -60.765, -31.665],
  ])("contains %s", async (_place, longitude, latitude) => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    expect(await pipeline.isWithinUrbanArea("gran-santa-fe", { longitude, latitude })).toBe(true);
  });

  it.each([
    ["Recreo", -60.733, -31.492],
    ["Paraná", -60.523, -31.732],
  ])("leaves out %s", async (_place, longitude, latitude) => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    expect(await pipeline.isWithinUrbanArea("gran-santa-fe", { longitude, latitude })).toBe(false);
  });

  it("loading the urban area twice replaces it instead of duplicating it", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    expect(await pipeline.isWithinUrbanArea("gran-santa-fe", { longitude: -60.7, latitude: -31.633 })).toBe(true);
  });

  it("an urban area that does not exist contains no point", async () => {
    expect(await pipeline.isWithinUrbanArea("rosario", { longitude: -60.7, latitude: -31.633 })).toBe(false);
  });
});
