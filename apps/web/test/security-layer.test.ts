import type { SecurityLayerExport } from "@habitat/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cellFeatures, loadSecurityLayer, separatorZoom, zoneFeatures } from "../src/security-layer.ts";

/** The Cell that holds the centre of Santa Fe (-31.6333, -60.7) at each resolution, and its average area by H3's published table. */
const RESOLUTIONS = [
  { resolution: 7, h3: "87b24d36effffff", km2: 5.161 },
  { resolution: 8, h3: "88b24d36e7fffff", km2: 0.737 },
  { resolution: 9, h3: "89b24d36e77ffff", km2: 0.105 },
];
const H3 = RESOLUTIONS[1]!.h3;

const banded = (h3: string, band = 1) => ({ h3, status: "banded" as const, band, weightedSum: 9.5, incidentCount: 3, topIncidents: [] });
const withoutBand = (h3: string, status: "insufficient_data" | "non_residential") => ({ h3, status, band: null, weightedSum: null, incidentCount: 0, topIncidents: [] });

/** Each Cell with a Band is a Zone of its own, unless a test says otherwise. */
const zonesOf = (cells: SecurityLayerExport["cells"]): SecurityLayerExport["zones"] =>
  cells.flatMap(({ h3, band }) => (band === null ? [] : [{ band, cells: [h3], outline: [[[-60.71, -31.63], [-60.7, -31.63], [-60.7, -31.64], [-60.71, -31.63]]] }]));

const layer = (cells: SecurityLayerExport["cells"], bands = 5, zones = zonesOf(cells)): SecurityLayerExport => ({
  version: 1,
  urbanArea: "gran-santa-fe",
  generatedAt: "2026-12-24T16:18:24.347Z",
  parameters: { h3Resolution: 8, neighborRingWeights: [0.5], minWeightedData: 2, minDwellingsPerKm2: 10, halfLifeMonths: 12, cutoffMonths: 24, bandScale: { kind: "quantiles", count: bands } },
  sources: [],
  cells,
  zones,
});

/** Area of a small ring of [longitude, latitude], in km². */
function areaOf(ring: number[][]): number {
  const km = ring.map(([longitude, latitude]) => [longitude! * 111.32 * Math.cos((latitude! * Math.PI) / 180), latitude! * 110.86]);
  const doubled = km.slice(1).reduce((sum, [x, y], i) => sum + km[i]![0]! * y! - x! * km[i]![1]!, 0);
  return Math.abs(doubled) / 2;
}

describe("the shapes of the Layer", () => {
  it.each(RESOLUTIONS)("draws a closed hexagon for a Cell of resolution $resolution", ({ h3, km2 }) => {
    const { features } = cellFeatures(layer([banded(h3)]));
    const [ring] = features[0]!.geometry.coordinates;

    expect(ring).toHaveLength(7);
    expect(ring![0]).toEqual(ring![6]);
    // Cells of one resolution are not all the same size.
    expect(areaOf(ring!) / km2).toBeGreaterThan(0.6);
    expect(areaOf(ring!) / km2).toBeLessThan(1.6);
  });

  it("colours a Cell by its Band, marks the one with insufficient data and draws nothing for a non-residential one", () => {
    const [first, second, third] = RESOLUTIONS.map(({ h3 }) => h3) as [string, string, string];
    const { features } = cellFeatures(layer([banded(first, 5), withoutBand(second, "insufficient_data"), withoutBand(third, "non_residential")]));

    expect(features.map(({ properties }) => properties)).toEqual([{ status: "banded", color: "#cacfe0" }, { status: "insufficient_data" }]);
  });

  it("asks for a closer zoom to separate smaller Cells", () => {
    const zooms = RESOLUTIONS.map(({ h3 }) => separatorZoom(layer([banded(h3)])));

    expect(zooms[0]).toBeLessThan(zooms[1]!);
    expect(zooms[1]).toBeLessThan(zooms[2]!);
    // A Cell of resolution 8 is about 0.9 km across, which is 24px at 38 m per pixel: zoom 10.8 at this latitude.
    expect(zooms[1]).toBeCloseTo(10.8, 0);
  });

  it("draws the outline of each Zone, with its holes", () => {
    const zone = { band: 2, cells: [H3], outline: [[[0, 0], [3, 0], [3, 3], [0, 0]], [[1, 0.5], [2, 0.5], [2, 1], [1, 0.5]]] as [number, number][][] };
    const { features } = zoneFeatures(layer([banded(H3, 2)], 5, [zone]));

    expect(features.map(({ geometry }) => geometry)).toEqual([{ type: "Polygon", coordinates: zone.outline }]);
  });

  it("draws a Layer with no Cells", () => {
    expect(zoneFeatures(layer([])).features).toEqual([]);
    expect(cellFeatures(layer([])).features).toEqual([]);
    expect(separatorZoom(layer([]))).toBe(0);
  });
});

describe("loading the Layer", () => {
  afterEach(() => vi.unstubAllGlobals());
  const serving = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

  it("reads the urban area's file", async () => {
    const exported = layer([banded(H3), withoutBand(H3, "non_residential")]);
    serving(exported);

    await expect(loadSecurityLayer("gran-santa-fe")).resolves.toEqual(exported);
    expect(fetch).toHaveBeenCalledWith("/data/gran-santa-fe/security-layer.json");
  });

  it.each([
    ["is missing", {}, 404],
    ["does not match the schema", { ...layer([]), version: 99 }, 200],
    ["leaves a Cell with a Band out of every Zone", layer([banded(H3)], 5, []), 200],
    ["has a Cell in two Zones", layer([banded(H3)], 5, [...zonesOf([banded(H3)]), ...zonesOf([banded(H3)])]), 200],
    ["has a Cell with no Band in a Zone", layer([withoutBand(H3, "insufficient_data")], 5, zonesOf([banded(H3)])), 200],
    ["has a Zone of another Band than its Cells", layer([banded(H3, 1)], 5, zonesOf([banded(H3, 2)])), 200],
    ["has a Zone with an open outline", layer([banded(H3)], 5, [{ band: 1, cells: [H3], outline: [[[0, 0], [1, 0], [1, 1], [0, 1]]] }]), 200],
    ["names a Cell that does not exist", layer([banded("fffffffffffffff")]), 200],
    ["has more Bands than the scale of colours", layer([banded(H3)], 6), 200],
  ])("fails with what the visitor reads when the file %s", async (_, body, status) => {
    serving(body, status);
    await expect(loadSecurityLayer("gran-santa-fe")).rejects.toThrow("No pudimos cargar el índice.");
  });
});
