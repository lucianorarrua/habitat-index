import { describe, expect, it } from "vitest";
import { GRAN_SANTA_FE, type MultiPolygon } from "../src/urban-areas/index.ts";
import neighbors from "./fixtures/gran-santa-fe-neighbors.json" with { type: "json" };
import { usePipeline } from "./harness.ts";

const pipeline = usePipeline();

describe("Gran Santa Fe urban area", () => {
  it.each([
    ["downtown Santa Fe", -60.7, -31.633],
    ["Colastiné", -60.6, -31.64],
    ["La Guardia", -60.645, -31.655],
    ["Alto Verde", -60.675, -31.665],
    ["Santo Tomé", -60.765, -31.665],
    ["the west end of Santo Tomé", -60.81, -31.66],
  ])("contains %s", async (_place, longitude, latitude) => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    expect(await pipeline.isWithinUrbanArea("gran-santa-fe", { longitude, latitude })).toBe(true);
  });

  it("contains every known place", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    const outside = [];
    for (const { names, point } of GRAN_SANTA_FE.places) {
      if (!(await pipeline.isWithinUrbanArea("gran-santa-fe", point))) outside.push(names[0]);
    }

    expect(outside).toEqual([]);
  });

  it.each([["Paraná", -60.523, -31.732]])("leaves out %s", async (_place, longitude, latitude) => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    expect(await pipeline.isWithinUrbanArea("gran-santa-fe", { longitude, latitude })).toBe(false);
  });

  // Each point is checked against its own municipality's IGN boundary first, so that it cannot drift
  // out of the neighbor and pass for the wrong reason. Neighbors are looked up by `in1`, never by name.
  it.each([
    ["Recreo", "820142", -60.733, -31.492],
    ["San José del Rincón", "820143", -60.567, -31.605],
    ["Sauce Viejo", "820158", -60.836, -31.772],
    ["Monte Vera", "823001", -60.678, -31.518],
  ])("leaves out the neighboring %s", async (name, in1, longitude, latitude) => {
    const neighbor = neighbors.features.find((feature) => feature.properties.in1 === in1)!;
    const { attribution, downloadedOn } = neighbor.properties;
    await pipeline.loadUrbanArea({
      slug: "neighbor",
      name,
      polygon: neighbor.geometry as MultiPolygon,
      source: { name: "IGN", attribution, version: downloadedOn },
      province: "Santa Fe",
      mainLocality: name, cities: [], places: [], securityIndex: GRAN_SANTA_FE.securityIndex, housingCost: GRAN_SANTA_FE.housingCost,
    });
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    expect(await pipeline.isWithinUrbanArea("neighbor", { longitude, latitude })).toBe(true);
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
