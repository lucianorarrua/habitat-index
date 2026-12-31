import { afterEach, describe, expect, it, vi } from "vitest";
import { SECURITY_BANDS } from "../src/bands.ts";
import { cellFeatures, paintBands, separatorZoom, zoneFeatures } from "../src/ground-layer.ts";
import { layerMismatchMessage, loadSecurityLayer } from "../src/security-layer.ts";
import { banded, layerOf, withoutBand, zonesOf } from "./layer-fixture.ts";

/** The Cell that holds the centre of Santa Fe (-31.6333, -60.7) at each resolution, and its average area by H3's published table. */
const RESOLUTIONS = [
  { resolution: 7, h3: "87b24d36effffff", km2: 5.161 },
  { resolution: 8, h3: "88b24d36e7fffff", km2: 0.737 },
  { resolution: 9, h3: "89b24d36e77ffff", km2: 0.105 },
];
const H3 = RESOLUTIONS[1]!.h3;

/** Area of a small ring of [longitude, latitude], in km². */
function areaOf(ring: number[][]): number {
  const km = ring.map(([longitude, latitude]) => [longitude! * 111.32 * Math.cos((latitude! * Math.PI) / 180), latitude! * 110.86]);
  const doubled = km.slice(1).reduce((sum, [x, y], i) => sum + km[i]![0]! * y! - x! * km[i]![1]!, 0);
  return Math.abs(doubled) / 2;
}

describe("the shapes of the Layer", () => {
  it.each(RESOLUTIONS)("draws a closed hexagon for a Cell of resolution $resolution", ({ h3, km2 }) => {
    const { features } = cellFeatures(paintBands(layerOf([banded(h3)]), SECURITY_BANDS));
    const [ring] = features[0]!.geometry.coordinates;

    expect(ring).toHaveLength(7);
    expect(ring![0]).toEqual(ring![6]);
    // Cells of one resolution are not all the same size.
    expect(areaOf(ring!) / km2).toBeGreaterThan(0.6);
    expect(areaOf(ring!) / km2).toBeLessThan(1.6);
  });

  it("colours a Cell by its Band, marks the one with insufficient data and draws nothing for a non-residential one", () => {
    const [first, second, third] = RESOLUTIONS.map(({ h3 }) => h3) as [string, string, string];
    const { features } = cellFeatures(paintBands(layerOf([banded(first, { band: 5 }), withoutBand(second, "insufficient_data"), withoutBand(third, "non_residential")]), SECURITY_BANDS));

    expect(features.map(({ properties }) => properties)).toEqual([{ status: "banded", color: "#cacfe0" }, { status: "insufficient_data", hatch: "plain" }]);
  });

  it("crosses the hatch of a Cell with insufficient data only when some Incident is in it, not just nearby", () => {
    const [own, nearby, empty] = RESOLUTIONS.map(({ h3 }) => h3) as [string, string, string];
    const { features } = cellFeatures(paintBands(layerOf([withoutBand(own, "insufficient_data", 2, 1), withoutBand(nearby, "insufficient_data", 2), withoutBand(empty, "non_residential", 2, 2)]), SECURITY_BANDS));

    expect(features.map(({ properties }) => properties)).toEqual([
      { status: "insufficient_data", hatch: "crossed" },
      { status: "insufficient_data", hatch: "plain" },
    ]);
  });

  it("asks for a closer zoom to separate smaller Cells", () => {
    const zooms = RESOLUTIONS.map(({ h3 }) => separatorZoom(layerOf([banded(h3)])));

    expect(zooms[0]).toBeLessThan(zooms[1]!);
    expect(zooms[1]).toBeLessThan(zooms[2]!);
    // A Cell of resolution 8 is about 0.9 km across, which is 24px at 38 m per pixel: zoom 10.8 at this latitude.
    expect(zooms[1]).toBeCloseTo(10.8, 0);
  });

  it("draws the outline of each Zone, with its holes", () => {
    const zone = { band: 2, cells: [H3], outline: [[[0, 0], [3, 0], [3, 3], [0, 0]], [[1, 0.5], [2, 0.5], [2, 1], [1, 0.5]]] as [number, number][][] };
    const { features } = zoneFeatures(layerOf([banded(H3, { band: 2 })], { zones: [zone] }));

    expect(features.map(({ geometry }) => geometry)).toEqual([{ type: "Polygon", coordinates: zone.outline }]);
  });

  it("draws a Layer with no Cells", () => {
    expect(zoneFeatures(layerOf([])).features).toEqual([]);
    expect(cellFeatures(paintBands(layerOf([]), SECURITY_BANDS)).features).toEqual([]);
    expect(separatorZoom(layerOf([]))).toBe(0);
  });
});

describe("a Layer next to the Incidents", () => {
  const layer = layerOf([], { generatedAt: "2026-12-23T16:18:24.347Z" });

  it("has nothing to say when both are of the same export, or there are no Incidents to compare it with", () => {
    expect(layerMismatchMessage(layer, "2026-12-23T16:18:24.347Z")).toBeUndefined();
    expect(layerMismatchMessage(layer, undefined)).toBeUndefined();
  });

  it.each(["2026-12-24T16:18:24.347Z", "2026-12-23T20:00:00.000Z"])("says its own date when the Incidents are of another export, %s", (incidentsGeneratedAt) => {
    expect(layerMismatchMessage(layer, incidentsGeneratedAt)).toBe("El índice no se actualizó junto con los hechos: se calculó el 23/12/2026.");
  });
});

describe("loading the Layer", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const serving = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

  it("reads the urban area's file", async () => {
    const exported = layerOf([banded(H3), withoutBand(H3, "non_residential")]);
    serving(exported);

    await expect(loadSecurityLayer("gran-santa-fe")).resolves.toEqual(exported);
    expect(fetch).toHaveBeenCalledWith("/data/gran-santa-fe/security-layer.json");
  });

  it("reads it from under the path where the web is published", async () => {
    vi.stubEnv("BASE_URL", "/habitat-index/");
    serving(layerOf([]));

    await loadSecurityLayer("gran-santa-fe");
    expect(fetch).toHaveBeenCalledWith("/habitat-index/data/gran-santa-fe/security-layer.json");
  });

  it.each([
    ["is missing", {}, 404],
    ["does not match the schema", { ...layerOf([]), version: 99 }, 200],
    ["is from before each Cell told its own Incidents", { ...layerOf([]), version: 1 }, 200],
    ["gives a Cell more Incidents of its own than it has in all", layerOf([withoutBand(H3, "insufficient_data", 1, 2)]), 200],
    ["leaves a Cell with a Band out of every Zone", layerOf([banded(H3)], { zones: [] }), 200],
    ["has a Cell in two Zones", layerOf([banded(H3)], { zones: [...zonesOf([banded(H3)]), ...zonesOf([banded(H3)])] }), 200],
    ["has a Cell with no Band in a Zone", layerOf([withoutBand(H3, "insufficient_data")], { zones: zonesOf([banded(H3)]) }), 200],
    ["has a Zone of another Band than its Cells", layerOf([banded(H3, { band: 1 })], { zones: zonesOf([banded(H3, { band: 2 })]) }), 200],
    ["has a Zone with an open outline", layerOf([banded(H3)], { zones: [{ band: 1, cells: [H3], outline: [[[0, 0], [1, 0], [1, 1], [0, 1]]] }] }), 200],
    ["names a Cell that does not exist", layerOf([banded("fffffffffffffff")]), 200],
    ["has more Bands than the scale of colours", layerOf([banded(H3)], { parameters: { bandScale: { kind: "quantiles", count: 6 } } }), 200],
  ])("fails with what the visitor reads when the file %s", async (_, body, status) => {
    serving(body, status);
    await expect(loadSecurityLayer("gran-santa-fe")).rejects.toThrow("No pudimos cargar el índice.");
  });
});
