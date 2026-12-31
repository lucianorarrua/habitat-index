import type { HousingCostLayerExport, SecurityLayerExport } from "@habitat/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { crossOf } from "../src/habitability.ts";
import { MethodologyArticle } from "../src/methodology-article.tsx";
import { TopCells } from "../src/top-cells.tsx";
import type { Load } from "../src/use-export.ts";
import { housingLayerOf, priced, withoutPrice } from "./housing-fixture.ts";
import { banded, layerOf, withoutBand } from "./layer-fixture.ts";
import { read as readMarkup } from "./read-markup.ts";

const [A, B, C, D, E, F] = ["88b24d36e7fffff", "88b24d36e3fffff", "88b24d3447fffff", "88b24d36e1fffff", "88b24d36ebfffff", "88b24d36e5fffff"] as const;
const ready = <T,>(data: T): Load<T> => ({ status: "ready", data });
const FAILED = { status: "failed" } as const;
const LOADING = { status: "loading" } as const;

/** `A`, `B` and `C` have both data, `D` lacks the price, `E` lacks both, and `F` has hardly any dwellings. */
const SECURITY = layerOf(
  [
    banded(A, { weightedSum: 3 }),
    banded(B, { weightedSum: 9 }),
    banded(C, { weightedSum: 40 }),
    banded(D, { weightedSum: 52.5 }),
    withoutBand(E, "insufficient_data"),
    withoutBand(F, "non_residential"),
  ],
  { parameters: { cutoffMonths: 18 } },
);
const HOUSING = housingLayerOf([priced(A, 2100), priced(B, 1208), priced(C, 900), withoutPrice(D), withoutPrice(E), withoutPrice(F, 0, "non_residential")], {}, { month: "2026-11" });

const page = (security: Load<SecurityLayerExport>, housing: Load<HousingCostLayerExport> | undefined) => (
  <MethodologyArticle layer={security} area={FAILED} onRetry={() => {}} housing={housing} onRetryHousing={() => {}} onRetryBoth={() => {}} />
);
/** Only the part of the habitability index, which is the last one. */
const partOf = (text: string) => text.slice(text.lastIndexOf("Cómo se calcula el Índice de habitabilidad"));
const read = (security: Load<SecurityLayerExport> = ready(SECURITY), housing: Load<HousingCostLayerExport> = ready(HOUSING)) =>
  partOf(readMarkup(page(security, housing)).replaceAll("\u00a0", " "));

describe("the part of the methodology page about the habitability index", () => {
  it("is not there without prices", () => {
    expect(renderToStaticMarkup(page(ready(SECURITY), undefined))).not.toMatch(/habitabilidad/i);
  });

  it("leads to the part of each of the two indexes it crosses", () => {
    const markup = renderToStaticMarkup(page(ready(SECURITY), ready(HOUSING)));
    expect([...markup.slice(markup.indexOf('id="habitabilidad"')).matchAll(/href="([^"]*)"/g)].map(([, href]) => href)).toEqual(["#seguridad", "#costo-de-vivienda"]);
  });

  it("takes its values from the two exported Layers", () => {
    const text = read();

    expect(text).toContain("los hechos de los últimos 18 meses y los avisos activos en noviembre de 2026");
    expect(text).toContain("Hexágonos que hoy tienen los dos datos: 3.");
    expect(text).toContain("Hoy el de precio falta en 1, el de hechos en 0 y los dos en 1.");
    expect(text).toContain("Cuántos hay hoy: 1.");
  });

  it("says from what value to what value each level goes, among all the Cells with that datum and not only the crossed ones", () => {
    // Four sums: the middles of their places are 12.5, 37.5, 62.5 and 87.5 %. `D`, with no price, is in the last third.
    const text = read();

    expect(text).toContain("Menos hechos3,0 | Precio más bajo900 |");
    expect(text).toContain("Intermedio9,0 a 40,0 | Intermedio1.208 |");
    expect(text).toContain("Más hechos52,5 | Más alto2.100 |");
  });

  it("says so of a level that no Cell falls in", () => {
    const text = read(ready(layerOf([banded(A)])), ready(housingLayerOf([priced(A, 900)])));

    expect(text).toContain("Menos hechosninguno | Precio más bajoninguno |");
    expect(text).toContain("Hexágonos que hoy tienen los dos datos: 1.");
  });

  it("says what the points of a datum count before the exception of the Cells with the same value", () => {
    expect(read()).toContain(
      "Se cuenta cuántos, de cada 100 hexágonos con ese dato, tienen un valor más alto que este. Esa cantidad son los puntos: con menos hechos o un precio más bajo, da más. Cada hexágono con el mismo valor, también este, cuenta como medio.",
    );
  });

  it("works out the made-up example with three weights", () => {
    // Over 20 % of the Cells in Incidents and over 60 % in price: 80 and 40 points.
    const text = read();

    expect(text).toContain("Hechos 50%, precio 50% | 80 × 50% + 40 × 50% | 60 |");
    expect(text).toContain("Hechos 80%, precio 20% | 80 × 80% + 40 × 20% | 72 |");
    expect(text).toContain("Hechos 20%, precio 80% | 80 × 20% + 40 × 80% | 48 |");
  });

  it.each([
    "Menos hechos y precio más bajo | Menos hechos y precio intermedio | Menos hechos y precio más alto |",
    "Falta el dato de hechos o de precio",
    "El peso cambia el puntaje, no los colores",
    "Compara partes de Gran Santa Fe entre sí.",
    "Hereda los límites de los dos índices.",
    "el transporte, los servicios ni las escuelas",
  ])("explains %j, with the Layers or without them", (part) => {
    expect(read()).toContain(part);
    expect(read(FAILED, FAILED)).toContain(part);
  });

  it.each<[string, Load<SecurityLayerExport>, Load<HousingCostLayerExport>]>([
    ["the security Layer", FAILED, ready(HOUSING)],
    ["the prices", ready(SECURITY), FAILED],
  ])("says that the values are missing, and why, without %s", (_, security, housing) => {
    const text = read(security, housing);

    expect(text).toContain("No pudimos cargar los datos de hechos y precios.");
    expect(text).toContain("Hexágonos que hoy tienen los dos datos: sin dato.");
    expect(text).toContain("Menos hechossin dato | Precio más bajosin dato |");
    expect(text).not.toMatch(/undefined|NaN|Infinity/);
  });

  it("does not call them missing while they load", () => {
    expect(read(ready(SECURITY), LOADING)).not.toMatch(/sin dato|No pudimos/);
  });

  it("says that the weight also changes the order of the list of the map, which it calls as the map does", () => {
    expect(read()).toMatch(/También cambia el orden de «Hexágonos con más puntaje»/);
    expect(readMarkup(<TopCells crossed={crossOf(SECURITY, HOUSING)} priceWeight={50} nameOf={() => null} namesStatus={undefined} chosen={undefined} onSelect={() => {}} />)).toContain("Hexágonos con más puntaje");
  });

  it("never judges a place", () => {
    expect(read()).not.toMatch(/\b(segur[ao]s?|car[ao]s?|barat[ao]s?|peligros[ao]s?|mejor|peor|conviene|recomend\w*)\b/i);
  });
});
