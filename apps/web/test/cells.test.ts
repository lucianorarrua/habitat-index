import type { SecurityCell, SecurityLayerExport } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { cellAt } from "../src/cells.ts";

/** The Cell that holds the centre of Santa Fe, and one next to it. */
const CENTRE = "88b24d36e7fffff";
const CENTRE_POINT: [number, number] = [-60.7, -31.6333];

const banded = (h3: string, over: Partial<Extract<SecurityCell, { status: "banded" }>> = {}): SecurityCell => ({
  h3, status: "banded", band: 1, weightedSum: 9.5, incidentCount: 3, topIncidents: [], ...over,
});

const layer = (cells: SecurityCell[], neighborRingWeights = [0.5]): SecurityLayerExport => ({
  version: 1,
  urbanArea: "gran-santa-fe",
  generatedAt: "2026-12-24T16:18:24.347Z",
  parameters: { h3Resolution: 8, neighborRingWeights, minWeightedData: 2, minDwellingsPerKm2: 10, halfLifeMonths: 12, cutoffMonths: 24, bandScale: { kind: "quantiles", count: 5 } },
  sources: [],
  cells,
  zones: cells.flatMap(({ h3, band }) => (band === null ? [] : [{ band, cells: [h3], outline: [] }])),
});

describe("the Cell at a point of the map", () => {
  it("is the one that holds the point", () => {
    expect(cellAt(layer([banded(CENTRE)]), CENTRE_POINT)?.h3).toBe(CENTRE);
  });

  it("is none outside the urban area", () => {
    expect(cellAt(layer([banded(CENTRE)]), [-58.38, -34.6])).toBeUndefined();
  });
});
