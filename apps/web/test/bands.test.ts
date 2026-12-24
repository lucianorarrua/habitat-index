import { describe, expect, it } from "vitest";
import { bandColor, bandPhrase } from "../src/bands.ts";

// The colours and phrases of DESIGN.md, "La escala de Franjas" and "Capa del Índice de seguridad".
const NIEBLA = "#cacfe0";
const LAVANDA_GRIS = "#aeb1d0";
const LAVANDA = "#9592b8";
const MALVA = "#7b6b97";
const CIRUELA = "#6a4775";

const FEWEST = "Entre las partes de Gran Santa Fe con menos hechos publicados, o más leves";
const FEWER = "Menos hechos publicados, o más leves, que en la mayor parte de Gran Santa Fe";
const MIDDLE = "En la mitad de la escala de Gran Santa Fe";
const MORE = "Más hechos publicados, o más graves, que en la mayor parte de Gran Santa Fe";
const MOST = "Entre las partes de Gran Santa Fe con más hechos publicados, o más graves";

const everyBand = <T>(count: number, of: (band: number, count: number) => T) => Array.from({ length: count }, (_, i) => of(i + 1, count));

describe("the scale of Bands", () => {
  it("goes from plum, band 1, to mist, the last one", () => {
    expect(everyBand(5, bandColor)).toEqual([CIRUELA, MALVA, LAVANDA, LAVANDA_GRIS, NIEBLA]);
  });

  it.each([2, 3, 4])("keeps both ends with %i Bands, and tells every one apart", (count) => {
    const colors = everyBand(count, bandColor);
    expect([colors[0], colors.at(-1)]).toEqual([CIRUELA, NIEBLA]);
    expect(new Set(colors).size).toBe(count);
  });

  it.each([
    [2, [MOST, FEWEST]],
    [3, [MOST, MIDDLE, FEWEST]],
    [4, [MOST, MORE, FEWER, FEWEST]],
    [5, [MOST, MORE, MIDDLE, FEWER, FEWEST]],
  ])("explains each of %i Bands", (count, phrases) => {
    expect(everyBand(count, bandPhrase)).toEqual(phrases);
  });
});
