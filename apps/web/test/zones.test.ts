import type { SecurityLayerExport } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { findZone, zoneSummary } from "../src/zones.ts";

/** Downtown Santa Fe at resolution 8, one of its neighbors, and another a few Cells away. */
const [CENTRE, BESIDE, APART] = ["88b24d36e7fffff", "88b24d36e3fffff", "88b24d3447fffff"] as const;
const banded = (h3: string, band: number, weightedSum: number) => ({ h3, status: "banded" as const, band, weightedSum, incidentCount: 3, topIncidents: [] });
const OUTLINE: [number, number][][] = [[[0, 0], [1, 0], [1, 1], [0, 0]]];

const layer: SecurityLayerExport = {
  version: 1,
  urbanArea: "gran-santa-fe",
  generatedAt: "2026-12-24T16:18:24.347Z",
  parameters: { h3Resolution: 8, neighborRingWeights: [0.5], minWeightedData: 2, minDwellingsPerKm2: 10, halfLifeMonths: 12, cutoffMonths: 24, bandScale: { kind: "quantiles", count: 5 } },
  sources: [],
  cells: [banded(CENTRE, 2, 21.5), banded(BESIDE, 2, 14.25), { h3: APART, status: "insufficient_data", band: null, weightedSum: null, incidentCount: 0, topIncidents: [] }],
  zones: [{ band: 2, cells: [CENTRE, BESIDE], outline: OUTLINE }],
};

describe("the Zone of a Cell", () => {
  it("is the one the export puts it in, and a Cell with no Band has none", () => {
    expect(findZone(layer, BESIDE)).toBe(layer.zones[0]);
    expect(findZone(layer, APART)).toBeUndefined();
  });

  it("says how large it is and between which weighted sums its Cells are", () => {
    const { km2, lowest, highest } = zoneSummary(layer, layer.zones[0]!);

    // A Cell of resolution 8 is about 0.74 km² on average, by H3's published table, give or take a third.
    expect(km2).toBeGreaterThan(1);
    expect(km2).toBeLessThan(2);
    expect([lowest, highest]).toEqual([14.25, 21.5]);
  });
});
