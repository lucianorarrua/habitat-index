import type { ExportedIncident, SecurityCell, SecurityLayerExport } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { cellAt, cellNamer, listCells, neighborWeightText, topIncidentsOf, weightedSumRange } from "../src/cells.ts";
import { groupByNeighborhood } from "../src/neighborhoods.ts";

/** The Cell that holds the centre of Santa Fe, and one next to it. */
const CENTRE = "88b24d36e7fffff";
const CENTRE_POINT: [number, number] = [-60.7, -31.6333];

const banded = (h3: string, over: Partial<Extract<SecurityCell, { status: "banded" }>> = {}): SecurityCell => ({
  h3, status: "banded", band: 1, weightedSum: 9.5, incidentCount: 3, topIncidents: [], ...over,
});

const withoutBand = (h3: string, status: "insufficient_data" | "non_residential", incidentCount = 0): SecurityCell => ({
  h3, status, band: null, weightedSum: null, incidentCount, topIncidents: [],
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

/** Incidents by what they name, with ids "1", "2"... in that order. */
const naming = (...places: { neighborhood?: string; locationText?: string }[]): ExportedIncident[] =>
  places.map(({ neighborhood = null, locationText = null }, i) => ({
    id: String(i + 1),
    crimeType: "robo",
    occurredOn: "2026-12-01",
    occurredOnApproximate: false,
    title: "Robo",
    locationText,
    neighborhood,
    locality: null,
    vehicle: null,
    geocodedPrecision: "street",
    coordinates: CENTRE_POINT,
    publications: [{ url: "https://example.com/1", source: "Diario", publishedOn: "2026-12-01" }],
  }));

/** A Cell whose Incidents are these, from the one that contributes the most to the least. */
const owedTo = (...ids: string[]) => banded(CENTRE, { topIncidents: ids.map((id, i) => ({ id, contribution: 10 - i })) });

describe("how a Cell is named", () => {
  const nameOf = (incidents: ExportedIncident[], ...ids: string[]) => cellNamer(incidents, groupByNeighborhood(incidents, []).neighborhoods)(owedTo(...ids));

  it("takes the two neighborhoods that its Incidents name the most", () => {
    const incidents = naming({ neighborhood: "Roma" }, { neighborhood: "Las Delicias" }, { neighborhood: "San José" }, { neighborhood: "Barrio San José" }, { neighborhood: "las delicias" });
    expect(nameOf(incidents, "1", "2", "3", "4", "5")).toBe("Cerca de Las Delicias y San José");
  });

  it("prefers, among those named as much, the one of the Incident that contributes the most", () => {
    const incidents = naming({ neighborhood: "Alvear" }, { neighborhood: "Roma" }, { neighborhood: "Zaspe" });
    expect(nameOf(incidents, "3", "2", "1")).toBe("Cerca de Zaspe y Roma");
  });

  it("takes only one when they name no other", () => {
    expect(nameOf(naming({ locationText: "Belgrano al 2000" }, { neighborhood: "Roma" }), "1", "2")).toBe("Cerca de Roma");
  });

  it("takes the place of the Incident that contributes the most when they name none", () => {
    const incidents = naming({ locationText: "Belgrano al 2000" }, { locationText: "avenida Luján al 2100" });
    expect(nameOf(incidents, "2", "1")).toBe("Cerca de avenida Luján al 2100");
  });

  it("is nothing without Incidents", () => {
    expect(nameOf([])).toBeNull();
  });
});

describe("the Incidents of a Cell", () => {
  it("keep the order of the Layer, each with its contribution", () => {
    const found = topIncidentsOf(owedTo("2", "1"), naming({}, {}));
    expect(found.map(({ incident, contribution }) => [incident.id, contribution])).toEqual([["2", 10], ["1", 9]]);
  });
});

describe("the weighted sums of the urban area", () => {
  it("go from the lowest to the highest of the Cells with a Band", () => {
    expect(weightedSumRange(layer([banded("a", { weightedSum: 12 }), withoutBand("b", "insufficient_data"), banded("c", { weightedSum: 3 }), banded("d", { weightedSum: 7 })]))).toEqual([3, 12]);
  });
});

describe("what the Incidents around a Cell weigh", () => {
  it.each([
    [[0.5], "De este hexágono y de los que lo rodean, que valen la mitad"],
    [[0.25], "De este hexágono y de los que lo rodean, que valen el 25 %"],
    [[1], "De este hexágono y de los que lo rodean, que valen lo mismo"],
    [[0.5, 0.25], "De este hexágono y de los que lo rodean, que valen menos"],
    [[], "De este hexágono"],
  ])("with rings of %j says %j", (weights, text) => {
    expect(neighborWeightText(weights)).toBe(text);
  });
});

describe("the Cells as a list", () => {
  it("goes from Band 1 to the last, each from the highest weighted sum to the lowest", () => {
    const { bands } = listCells(layer([banded("a", { band: 5, weightedSum: 1 }), banded("b", { weightedSum: 20 }), banded("c", { weightedSum: 30 }), banded("d", { band: 2, weightedSum: 9 })]));

    expect(bands.map(({ band, cells }) => [band, cells.map(({ h3 }) => h3)])).toEqual([[1, ["c", "b"]], [2, ["d"]], [3, []], [4, []], [5, ["a"]]]);
  });

  it("then has the ones with insufficient data and Incidents nearby, and only counts the others", () => {
    const { insufficient, withoutIncidents, nonResidential } = listCells(
      layer([withoutBand("a", "insufficient_data", 1), withoutBand("b", "insufficient_data"), withoutBand("c", "insufficient_data", 4), withoutBand("d", "non_residential", 2), withoutBand("e", "non_residential")]),
    );

    expect(insufficient.map(({ h3 }) => h3)).toEqual(["c", "a"]);
    expect(withoutIncidents).toBe(1);
    expect(nonResidential).toBe(2);
  });
});
