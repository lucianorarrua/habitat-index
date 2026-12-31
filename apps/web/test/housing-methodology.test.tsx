import type { HousingCostLayerExport } from "@habitat/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MethodologyArticle } from "../src/methodology-article.tsx";
import { HasParts, MethodologyLink } from "../src/methodology-link.tsx";
import type { Load } from "../src/use-export.ts";
import { housingLayerOf, priced } from "./housing-fixture.ts";
import { layerOf } from "./layer-fixture.ts";
import { read } from "./read-markup.ts";

const page = (housing: Load<HousingCostLayerExport> | undefined) => (
  <MethodologyArticle layer={{ status: "ready", data: layerOf([]) }} area={{ status: "failed" }} onRetry={() => {}} housing={housing} onRetryHousing={() => {}} onRetryBoth={() => {}} />
);
const headings = (housing: Load<HousingCostLayerExport> | undefined) => [...renderToStaticMarkup(page(housing)).matchAll(/<h([12])[^>]*>([^<]*)/g)].map(([, level, text]) => `${level} ${text}`);

/** With parameters that are not the ones in use, to tell that nothing is written by hand. */
const other = housingLayerOf([priced("88b24d36e7fffff", 1208)]);
const LAYER: HousingCostLayerExport = { ...other, parameters: { ...other.parameters, neighborRingWeights: [0.25], minWeightedListings: 7, minUsdPerM2: 150, maxUsdPerM2: 5500 } };

describe("the methodology page with every index", () => {
  it("has a part for each one, and leads to all of them from the start", () => {
    expect(headings({ status: "ready", data: LAYER })).toEqual(["1 Metodología", "2 Cómo se calcula el Índice de seguridad", "2 Cómo se calcula el Índice de costo de vivienda", "2 Cómo se calcula el Índice de habitabilidad"]);
    expect(renderToStaticMarkup(page({ status: "ready", data: LAYER }))).toMatch(/href="#seguridad".*href="#costo-de-vivienda".*href="#habitabilidad".*id="seguridad".*id="costo-de-vivienda".*id="habitabilidad"/);
  });

  it("is only about the security one without prices, as before there were any", () => {
    expect(headings(undefined).slice(0, 2)).toEqual(["1 Cómo se calcula el Índice de seguridad", "2 De dónde salen los Hechos"]);
    expect(read(page(undefined))).not.toContain("vivienda en particular");
  });

  it("makes its title and those of its parts larger than those of the sections, and changes nothing without prices", () => {
    const sizes = (housing: Load<HousingCostLayerExport> | undefined) => new Set([...renderToStaticMarkup(page(housing)).matchAll(/<h([1-3]) [^>]*class="[^"]*?(text-[\w-]+)/g)].map(([, level, size]) => `h${level} ${size}`));

    expect(sizes({ status: "ready", data: LAYER })).toEqual(new Set(["h1 text-page-title", "h2 text-part-title", "h3 text-title"]));
    expect(sizes(undefined)).toEqual(new Set(["h1 text-title", "h2 text-title"]));
  });

  it("takes the values of the prices from the exported Layer", () => {
    const text = read(page({ status: "ready", data: LAYER }));

    expect(text).toContain("Mes de los datos: diciembre de 2026.");
    expect(text).toContain("menos de 150 o más de 5.500 dólares por m²");
    expect(text).toContain("los pesos tienen que sumar 7 o más");
    expect(text).toContain("En los de alrededor pesa menos (0,25)");
    expect(text).toContain("Son 5, con la misma cantidad de hexágonos, o casi.");
    expect(text).toContain("Hoy tienen precio 1 hexágonos con todas las viviendas, 0 con casas y 0 con departamentos.");
  });

  it.each([
    "avisos publicados en un buscador inmobiliario",
    "pero no repetirlo desde el origen solo con lo que hay en el repositorio",
    "Los PH cuentan como departamentos.",
    "Los de un precio de relleno: los formados solo por unos, de tres cifras o más, como 111.111, y 123.456 y 1.234.567 exactos.",
    "Los demás cuentan, también 99.999 o 222.222, porque pueden ser reales.",
    "la mediana ponderada: el precio que deja a cada lado la mitad del peso de los avisos",
    "la mediana es el primer precio con el que la suma pasa la mitad del total",
    "es el punto medio entre ese precio y el siguiente",
    "donde predominan los departamentos el precio sube también por eso",
    "Son precios pedidos, no de cierre.",
    "La superficie es la que informa el aviso.",
    "La ubicación es aproximada.",
    "el valor puede cambiar mucho de un mes a otro",
  ])("explains %j, with the prices or without them", (part) => {
    expect(read(page({ status: "ready", data: LAYER }))).toContain(part);
    expect(read(page({ status: "failed" }))).toContain(part);
  });

  it("says that the values are missing, and why, when the prices cannot be loaded", () => {
    const text = read(page({ status: "failed" }));

    expect(text).toContain("No pudimos cargar los precios.");
    expect(text).toMatch(/Mínimo de avisos [^|]*\| sin dato/);
    expect(text).not.toMatch(/undefined|NaN/);
  });
});

describe("the link to the methodology page", () => {
  const links = (hasParts: boolean) => [...renderToStaticMarkup(<HasParts value={hasParts}><MethodologyLink /><MethodologyLink part="housing" /><MethodologyLink part="habitability" /></HasParts>).matchAll(/href="([^"]*)"/g)].map(([, href]) => href);

  it("leads to the part of the index it is in, when the page has parts", () => {
    expect(links(true)).toEqual(["/metodologia#seguridad", "/metodologia#costo-de-vivienda", "/metodologia#habitabilidad"]);
    expect(links(false)[0]).toBe("/metodologia");
  });
});
