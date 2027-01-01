import type { SecurityIndexParameters, SecurityLayerExport, UrbanAreaExport } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { MethodologyArticle } from "../src/methodology-article.tsx";
import type { Load } from "../src/use-export.ts";
import { banded, layerOf } from "./layer-fixture.ts";
import { read as readMarkup } from "./read-markup.ts";

/** Two Cells of Santa Fe, of 0.57 km² each: H3's published average, 0.74, is for the whole world. */
const [FIRST, SECOND] = ["88b24d36e7fffff", "88b24d36e5fffff"] as const;

const CENSUS = { id: "census", name: "INDEC, Censo 2022", attribution: "INDEC / Rodriguez & de Grande (CONICET) / Nissim Lebovits", version: "1.3.1" };
const layer = (parameters: Partial<SecurityIndexParameters> = {}) =>
  layerOf([banded(FIRST, { band: 1, weightedSum: 50.14 }), banded(SECOND, { band: 5, weightedSum: 7.21 })], { parameters, sources: [CENSUS] });

const area: UrbanAreaExport = {
  version: 1,
  slug: "gran-santa-fe",
  name: "Gran Santa Fe",
  generatedAt: "2026-12-24T16:18:24.347Z",
  source: { name: "IGN", attribution: "FUENTE: Instituto Geográfico Nacional de la República Argentina", version: "2026-12-07" },
};

const ready = <T,>(data: T): Load<T> => ({ status: "ready", data });
const FAILED = { status: "failed" } as const;

const read = (layerLoad: Load<SecurityLayerExport>, areaLoad: Load<UrbanAreaExport> = ready(area)) =>
  readMarkup(<MethodologyArticle layer={layerLoad} area={areaLoad} onRetry={() => {}} housing={undefined} onRetryHousing={() => {}} onRetryBoth={() => {}} />);

describe("the values of the methodology page", () => {
  it("come from the exported Layer", () => {
    const text = read(ready(layer()));

    expect(text).toContain("0,57 km²");
    expect(text).toContain("810 m de lado a lado");
    expect(text).toMatch(/Vida media [^|]*\| 12 meses/);
    expect(text).toMatch(/Corte [^|]*\| 24 meses/);
    expect(text).toMatch(/Mínimo de datos [^|]*\| 2 \|/);
    expect(text).toMatch(/Vecinos [^|]*\| 0,5 \|/);
    expect(text).toMatch(/Franjas [^|]*\| 5, con la misma cantidad de hexágonos, o casi/);
    expect(text).toMatch(/Mínimo de viviendas [^|]*\| 10 por km²/);
    expect(text).toContain("va de 7,2 a 50,1");
    expect(text).toContain("Fecha del cálculo: 24/12/2026");
  });

  it("never call 0 a weighted sum that is not, as the panels do not", () => {
    const text = read(ready(layerOf([banded(FIRST, { weightedSum: 50.14 }), banded(SECOND, { weightedSum: 0.02 })])));

    expect(text).toContain("va de menos de 0,1 a 50,1");
  });

  it("change with the parameters the Layer was exported with", () => {
    const other = layer({ neighborRingWeights: [0.6, 0.25], minWeightedData: 3.5, halfLifeMonths: 6, cutoffMonths: 18, bandScale: { kind: "cuts", cuts: [10, 30.5] }, minDwellingsPerKm2: 25 });
    const text = read(ready(other));

    expect(text).toMatch(/Vecinos [^|]*\| 0,6 en el anillo 1 y 0,25 en el anillo 2/);
    expect(text).toMatch(/Mínimo de datos [^|]*\| 3,5 \|/);
    expect(text).toContain("la vida media (6 meses)");
    expect(text).toContain("Después del corte (18 meses)");
    expect(text).toMatch(/Franjas [^|]*\| 3, con cortes en 10 y 30,5/);
    expect(text).toContain("cortes fijos de la Suma ponderada: 10 y 30,5.");
    expect(text).toContain("mínimo de viviendas (25 por km²)");
    // Under fixed cuts, a Cell's Band does not depend on the others.
    expect(text).not.toContain("porque cambiaron los demás");
  });

  it("say what share of the hexagons each Band takes", () => {
    const text = read(ready(layer({ bandScale: { kind: "shares", shares: [10, 15, 25, 25, 25] } })));

    expect(text).toMatch(/Franjas [^|]*\| 5, desde la 1: 10 %, 15 %, 25 %, 25 % y 25 % de los hexágonos/);
    expect(text).toContain("el primero es el 10 % con las sumas más altas, y los que siguen tienen el 15 %, 25 %, 25 % y 25 %.");
    expect(text).toContain("porque cambiaron los demás");
  });

  it("say how the Incidents known only by neighborhood count, or that they do not", () => {
    const counted = read(ready(layer({ neighborhoodRadiusMeters: 800 })));
    expect(counted).toContain("(800 m a la redonda)");
    expect(counted).toMatch(/Ubicados solo por Barrio [^|]*\| 800 m/);

    const leftOut = read(ready(layer({ neighborhoodRadiusMeters: 0 })));
    expect(leftOut).toContain("Los ubicados solo por Barrio. No se sabe");
    expect(leftOut).not.toContain("a la redonda");
    expect(leftOut).toMatch(/Ubicados solo por Barrio [^|]*\| No cuentan/);
  });

  it("make up the example, whose weights add up", () => {
    const text = read(ready(layer()));

    expect(text).toMatch(/Robo con arma, sin heridos hoy, en el hexágono \| 6 × 1 × 1 \| 6 \|/);
    expect(text).toMatch(/Hurto hace 12 meses, en el hexágono \| 2 × 0,5 × 1 \| 1 \|/);
    expect(text).toMatch(/Herido de bala hoy, en un hexágono vecino \| 8 × 1 × 0,5 \| 4 \|/);
    expect(text).toMatch(/Suma ponderada \| 11 \|/);
  });

  it("say nothing of the neighbors that a Layer without them does not count", () => {
    const text = read(ready(layer({ neighborRingWeights: [] })));

    expect(text).toMatch(/Vecinos [^|]*\| 0 \|/);
    expect(text).toContain("los Hechos que pasaron adentro. Cada Hecho aporta:");
    expect(text).toContain("un Hecho pesa 1. En los de alrededor no cuenta.");
    expect(text).toContain("En el mapa va sin marca. |");
    expect(text).not.toContain("en un hexágono vecino");
    expect(text).toMatch(/Suma ponderada \| 7 \|/);
    expect(text).not.toContain("En el borde, la suma puede quedar algo baja");
  });

  it("say what the neighbors add when they count", () => {
    const text = read(ready(layer()));

    expect(text).toContain("los Hechos que pasaron adentro y en los hexágonos vecinos. Cada Hecho aporta:");
    expect(text).toContain("un Hecho pesa 1. En los de alrededor pesa menos (0,5), porque");
    expect(text).toContain("En el mapa va sin marca, y sus Hechos cuentan igual para los hexágonos vecinos.");
  });

  it("can be read from a Layer with no Cells", () => {
    const text = read(ready({ ...layer(), cells: [], zones: [] }));

    expect(text).not.toContain("NaN");
    expect(text).toContain("Hoy 0 tienen Franja");
  });
});

/** What the page must explain whether or not there are values: the formula, the limits, the kinds of Cells and the sources. */
const TEXT = [
  "Gravedad × Peso por antigüedad × cercanía",
  "Solo cuenta lo que publicaron los medios.",
  "Que falten Hechos no quiere decir que no haya pasado nada.",
  "Es por superficie, no por cantidad de habitantes.",
  "En el borde, la suma puede quedar algo baja.",
  "Un parque o una laguna puede figurar como residencial.",
  "Los ubicados solo por Barrio",
  "Los pendientes de revisión.",
  "Los que tienen una altura o una esquina que no encontramos.",
  "Celda con datos insuficientes",
  "Hubo hechos, faltan datos para compararlo",
  "Celda no residencial",
  "en la parte que está dentro de Gran Santa Fe",
  "Si la fecha es aproximada, se cuenta desde esa fecha.",
  "INDEC, Censo 2022",
  "pueden cambiar",
];

describe("the methodology page without the Layer", () => {
  it.each(TEXT)("still explains %j", (part) => {
    expect(read(ready(layer()))).toContain(part);
    expect(read(FAILED, FAILED)).toContain(part);
  });

  it("says that the values are missing, and why", () => {
    const text = read(FAILED, FAILED);

    expect(text).toContain("No pudimos cargar el índice.");
    expect(text).toMatch(/Vida media [^|]*\| sin dato/);
    expect(text).toMatch(/Mínimo de datos [^|]*\| sin dato/);
    expect(text).toMatch(/Suma ponderada \| sin dato/);
    expect(text).not.toMatch(/undefined|NaN/);
  });

  it("does not call them missing while they load", () => {
    const text = read({ status: "loading" }, { status: "loading" });

    expect(text).not.toContain("sin dato");
    expect(text).not.toContain("No pudimos");
  });
});

describe("the severities and the sources", () => {
  it("gives every crime type of the taxonomy its severity", () => {
    const text = read(FAILED, FAILED);

    expect(text).toContain("Homicidio doloso | 10 |");
    expect(text).toContain("Robo en vivienda con moradores | 7 |");
    expect(text).toContain("Robo o hurto de bicicleta · Hurto · Tentativa de robo o hurto · Amenazas | 2 |");
    expect(text).toContain("Daños | 1 |");
    expect(text).toContain("«Otro» no tiene Gravedad");
  });

  it("credits the census and the polygon with their versions and licences", () => {
    expect(read(ready(layer()))).toMatch(/INDEC, Censo 2022 [^|]*INDEC \/ Rodriguez & de Grande \(CONICET\) \/ Nissim Lebovits[^|]*versión 1\.3\.1[^|]*\| CC-BY 4\.0/);
    expect(read(ready(layer()))).toMatch(/IGN [^|]*FUENTE: Instituto Geográfico Nacional de la República Argentina[^|]*7\/12\/2026[^|]*\| Términos de uso del IGN/);
  });

  it("knows the census by its id, and credits any other source on its own", () => {
    const renamed = { ...CENSUS, name: "Viviendas 2022" };
    const other = { id: "other", name: "Censo de comercios", attribution: "Whoever made it", version: "3" };
    const text = read(ready({ ...layer(), sources: [other, renamed] }));

    expect(text).toMatch(/Viviendas 2022 [^|]*Las viviendas por Radio censal[^|]*versión 1\.3\.1[^|]*\| CC-BY 4\.0/);
    expect(text).toMatch(/Censo de comercios [^|]*Whoever made it, versión 3[^|]*\| Ver la fuente/);
  });
});

it("calls a Cell a hexagon, but for where it introduces the term and names its two kinds without a Band", () => {
  expect(read(ready(layer())).match(/Celda[^|:]{0,25}/g)).toEqual(["Celda", "Celda con datos insuficientes ", "Celda no residencial "]);
});
