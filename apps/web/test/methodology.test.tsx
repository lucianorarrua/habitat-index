import type { SecurityIndexParameters, SecurityLayerExport, UrbanAreaExport } from "@habitat/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MethodologyArticle } from "../src/methodology-article.tsx";
import type { Load } from "../src/use-export.ts";

/** Two Cells of Santa Fe, of 0.57 km² each: H3's published average, 0.74, is for the whole world. */
const [FIRST, SECOND] = ["88b24d36e7fffff", "88b24d36e5fffff"] as const;

const parameters: SecurityIndexParameters = {
  h3Resolution: 8,
  neighborRingWeights: [0.5],
  minWeightedData: 2,
  halfLifeMonths: 12,
  cutoffMonths: 24,
  bandScale: { kind: "quantiles", count: 5 },
  minDwellingsPerKm2: 10,
};

const banded = (h3: string, band: number, weightedSum: number) => ({ h3, status: "banded" as const, band, weightedSum, incidentCount: 3, topIncidents: [] });

const layer = (changes: Partial<SecurityIndexParameters> = {}): SecurityLayerExport => ({
  version: 1,
  urbanArea: "gran-santa-fe",
  generatedAt: "2026-12-24T16:18:24.347Z",
  parameters: { ...parameters, ...changes },
  sources: [{ id: "census", name: "INDEC, Censo 2022", attribution: "INDEC / Rodriguez & de Grande (CONICET) / Nissim Lebovits", version: "1.3.1" }],
  cells: [banded(FIRST, 1, 50.14), banded(SECOND, 5, 7.21)],
  zones: [
    { band: 1, cells: [FIRST], outline: [] },
    { band: 5, cells: [SECOND], outline: [] },
  ],
});

const area: UrbanAreaExport = {
  version: 1,
  slug: "gran-santa-fe",
  name: "Gran Santa Fe",
  generatedAt: "2026-12-24T16:18:24.347Z",
  source: { name: "IGN", attribution: "FUENTE: Instituto Geográfico Nacional de la República Argentina", version: "2026-12-07" },
};

const ready = <T,>(data: T): Load<T> => ({ status: "ready", data });
const FAILED = { status: "failed" } as const;

/** What a visitor reads, one block or table cell after the other, with ` | ` between them. */
const read = (layerLoad: Load<SecurityLayerExport>, areaLoad: Load<UrbanAreaExport> = ready(area)) =>
  renderToStaticMarkup(<MethodologyArticle layer={layerLoad} area={areaLoad} onRetry={() => {}} />)
    .replace(/<\/(p|td|th|li|h\d|caption|dt|dd)>/g, " | ")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ");

describe("the values of the methodology page", () => {
  it("come from the exported Layer", () => {
    const text = read(ready(layer()));

    expect(text).toContain("0,57 km²");
    expect(text).toContain("810 m de lado a lado");
    expect(text).toMatch(/Vida media [^|]*\| 12 meses/);
    expect(text).toMatch(/Corte [^|]*\| 24 meses/);
    expect(text).toMatch(/Mínimo de datos [^|]*\| 2 \|/);
    expect(text).toMatch(/Vecinos [^|]*\| 0,5 \|/);
    expect(text).toMatch(/Franjas [^|]*\| 5, con la misma cantidad de hexágonos/);
    expect(text).toMatch(/Mínimo de viviendas [^|]*\| 10 por km²/);
    expect(text).toContain("va de 7,2 a 50,1");
    expect(text).toContain("Fecha de los datos: 24/12/2026");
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
    expect(text).toMatch(/en un hexágono vecino \| 8 × 1 × 0 \| 0 \|/);
    expect(text).not.toContain("En el borde, la suma puede quedar algo baja");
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
  "Los ubicados solo por Barrio.",
  "Los pendientes de revisión.",
  "Celda con datos insuficientes",
  "Celda no residencial",
  "INDEC, Censo 2022",
  "provisorios",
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
});
