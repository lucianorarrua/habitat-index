import type { ExportedIncident } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { cellAt, cellNamer, listCells, neighborWeightText, topIncidentsOf, weightedSumRange } from "../src/cells.ts";
import { SECURITY_BANDS } from "../src/bands.ts";
import { paintBands } from "../src/ground-layer.ts";
import { groupByNeighborhood } from "../src/neighborhoods.ts";
import { banded, layerOf, withoutBand } from "./layer-fixture.ts";

/** The Cell that holds the centre of Santa Fe, and one next to it. */
const CENTRE = "88b24d36e7fffff";
const CENTRE_POINT: [number, number] = [-60.7, -31.6333];

describe("the Cell at a point of the map", () => {
  it("is the one that holds the point", () => {
    expect(cellAt(paintBands(layerOf([banded(CENTRE)]), SECURITY_BANDS), CENTRE_POINT)?.h3).toBe(CENTRE);
  });

  it("is none outside the urban area", () => {
    expect(cellAt(paintBands(layerOf([banded(CENTRE)]), SECURITY_BANDS), [-58.38, -34.6])).toBeUndefined();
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
    isAnywhereOnStreet: false,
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

  it.each([
    ["inmediaciones de Pasaje 78 bis al 4000", "Cerca de Pasaje 78 bis al 4000"],
    ["esquina de Neuquén y Rivadavia", "Cerca de Neuquén y Rivadavia"],
    ["Inmediaciones del Parque Garay", "Cerca del Parque Garay"],
    ["inmediaciones al hospital Cullen", "Cerca del hospital Cullen"],
    ["inmediaciones a la terminal", "Cerca de la terminal"],
    ["en inmediaciones de la basílica de Guadalupe", "Cerca de la basílica de Guadalupe"],
    ["la esquina de Las Heras y Junín", "Cerca de Las Heras y Junín"],
    ["el cruce de Lamadrid y Jujuy", "Cerca del cruce de Lamadrid y Jujuy"],
    ["Esquina Lamadrid y Jujuy", "Cerca de Esquina Lamadrid y Jujuy"],
  ])("reads well after a place such as %j", (locationText, name) => {
    expect(nameOf(naming({ locationText }), "1")).toBe(name);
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
    expect(weightedSumRange(layerOf([banded("a", { weightedSum: 12 }), withoutBand("b", "insufficient_data"), banded("c", { weightedSum: 3 }), banded("d", { weightedSum: 7 })]))).toEqual([3, 12]);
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
    const { bands } = listCells(layerOf([banded("a", { band: 5, weightedSum: 1 }), banded("b", { weightedSum: 20 }), banded("c", { weightedSum: 30 }), banded("d", { band: 2, weightedSum: 9 })]));

    expect(bands.map(({ band, cells }) => [band, cells.map(({ h3 }) => h3)])).toEqual([[1, ["c", "b"]], [2, ["d"]], [3, []], [4, []], [5, ["a"]]]);
  });

  it("sets apart the ones with insufficient data and Incidents of their own", () => {
    const { withOwnIncidents, withOnlyNearbyIncidents } = listCells(
      layerOf([withoutBand("a", "insufficient_data", 1, 1), withoutBand("b", "insufficient_data", 5), withoutBand("c", "insufficient_data", 3, 1), withoutBand("d", "non_residential", 2, 2)]),
    );

    expect(withOwnIncidents.map(({ h3 }) => h3)).toEqual(["c", "a"]);
    expect(withOnlyNearbyIncidents.map(({ h3 }) => h3)).toEqual(["b"]);
  });

  it("orders the ones with Incidents of their own by how many are inside, then by how many count", () => {
    const { withOwnIncidents } = listCells(
      layerOf([withoutBand("a", "insufficient_data", 4, 1), withoutBand("b", "insufficient_data", 9, 1), withoutBand("c", "insufficient_data", 3, 3)]),
    );

    expect(withOwnIncidents.map(({ h3 }) => h3)).toEqual(["c", "b", "a"]);
  });

  it("then has the ones with insufficient data and Incidents nearby, and only counts the others", () => {
    const { withOnlyNearbyIncidents, withoutIncidents, nonResidential } = listCells(
      layerOf([withoutBand("a", "insufficient_data", 1), withoutBand("b", "insufficient_data"), withoutBand("c", "insufficient_data", 4), withoutBand("d", "non_residential", 2), withoutBand("e", "non_residential")]),
    );

    expect(withOnlyNearbyIncidents.map(({ h3 }) => h3)).toEqual(["c", "a"]);
    expect(withoutIncidents).toBe(1);
    expect(nonResidential).toBe(2);
  });
});
