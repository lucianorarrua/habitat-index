import { describe, expect, it } from "vitest";
import { CellList } from "../src/cell-list.tsx";
import { banded, layerOf, withoutBand } from "./layer-fixture.ts";
import { read } from "./read-markup.ts";

const layer = layerOf([banded("88b24d36e7fffff", { weightedSum: 50.14 })]);

describe("the Cells as a list, for whoever cannot use the map", () => {
  it("names each Cell by its Incidents", () => {
    const text = read(<CellList layer={layer} nameOf={() => "Cerca de Roma"} incidentsStatus={undefined} onSelect={() => {}} />);

    expect(text).toContain("Cerca de RomaSuma ponderada 50,1. 3 hechos cuentan.");
  });

  it("says once which way the weighted sum goes, and its range", () => {
    const two = layerOf([banded("88b24d36e7fffff", { weightedSum: 50.14 }), banded("88b24d36e5fffff", { band: 5, weightedSum: 7.21 })]);
    const text = read(<CellList layer={two} nameOf={() => null} incidentsStatus={undefined} onSelect={() => {}} />);

    expect(text.split("Más alta es más hechos cerca, o más graves. En Gran Santa Fe va de 7,2 a 50,1.")).toHaveLength(2);
  });

  it("tells apart the Cells with Incidents but not enough data, with how many are inside", () => {
    const cells = layerOf([withoutBand("88b24d36e7fffff", "insufficient_data", 3, 1), withoutBand("88b24d36e5fffff", "insufficient_data", 2, 2), withoutBand("88b24d36e1fffff", "insufficient_data", 1)]);
    const text = read(<CellList layer={cells} nameOf={() => "Cerca de Roma"} incidentsStatus={undefined} onSelect={() => {}} />);
    const [, own, nearby] = text.split(/Hubo hechos, faltan datos para compararlo|Datos insuficientes/);

    expect(own).toContain("Cerca de Roma2 hechos adentro. | Cerca de Roma1 hecho adentro y 2 hechos cerca. |");
    expect(nearby).toContain("Cerca de Roma1 hecho cerca. |");
  });

  it("is still there without the Incidents, and says that they did not load", () => {
    const text = read(<CellList layer={layer} nameOf={() => null} incidentsStatus="No pudimos cargar los hechos. Probá de nuevo." onSelect={() => {}} />);

    expect(text).toContain("No pudimos cargar los hechos. Probá de nuevo.");
    expect(text).toContain("Franja 1 de 5");
    expect(text).toContain("HexágonoSuma ponderada 50,1. 3 hechos cuentan.");
    // The place may well be known: what is missing is the file that tells it.
    expect(text).not.toContain("Sin un lugar conocido");
  });
});
