import type { DwellingType, HousingCostCell, HousingCostLayerExport } from "@habitat/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Attribution } from "../src/attribution.tsx";
import { HousingBlock } from "../src/housing-block.tsx";
import { HousingCellList } from "../src/housing-cell-list.tsx";
import { HousingCellPanel } from "../src/housing-cell-panel.tsx";
import { HasParts } from "../src/methodology-link.tsx";
import type { Load } from "../src/use-export.ts";
import { HousingZonePanel } from "../src/zone-panel.tsx";
import { housingLayerOf, priced, withoutPrice } from "./housing-fixture.ts";
import { OUTLINE } from "./layer-fixture.ts";
import { read as readMarkup } from "./read-markup.ts";

const [CENTRE, BESIDE, APART] = ["88b24d36e7fffff", "88b24d36e3fffff", "88b24d3447fffff"] as const;
const SOURCE = "avisos publicados en un buscador inmobiliario";
const read = (node: Parameters<typeof readMarkup>[0]) => readMarkup(node).replaceAll("\u00a0", " ");
const nothing = () => {};

describe("the panel of a Cell with a price", () => {
  const cell = priced(CENTRE, 1208, { band: 1, listingCount: 14 });
  const layer = housingLayerOf([cell], { house: [priced(CENTRE, 980, { band: 2, listingCount: 9 })] });
  const panel = (of: HousingCostCell, type: DwellingType) => read(<HousingCellPanel ref={null} cell={of} name="Cerca de Roma" layer={layer} type={type} onClose={nothing} />);

  it("says its price, its Band, where it is, how many listings count, the month and the source", () => {
    const text = panel(cell, "all");

    expect(text).toContain("Franja 1 de 5Cerca de Roma");
    expect(text).toContain("US$ 1.208 por m²");
    expect(text).toContain("Entre las partes de Gran Santa Fe con el precio más alto.");
    expect(text).toContain("Avisos que cuentan | 14 | De este hexágono y de los que lo rodean, que valen la mitad.");
    expect(text).toContain("Mediana del precio pedido de venta: el precio que deja a cada lado la mitad del peso de los avisos.");
    expect(text).toContain("Mes | diciembre de 2026");
    expect(text).toContain(`Fuente: ${SOURCE}.`);
  });

  it("shows what is behind the mixed price, and which type does not reach the minimum", () => {
    expect(panel(cell, "all")).toContain("Casas: US$ 980 | Departamentos: sin datos suficientes |");
  });

  it("says which type it is of when only one is seen, and not the others", () => {
    const text = panel(layer.byDwellingType.house.cells[0]!, "house");

    expect(text).toContain("US$ 980 por m²");
    expect(text).toContain("Precio más alto que en la mayor parte de Gran Santa Fe, solo con casas.");
    expect(text).not.toContain("Departamentos:");
  });
});

describe("the panel of a Cell without a price", () => {
  const panel = (cell: HousingCostCell, type: DwellingType = "all") => read(<HousingCellPanel ref={null} cell={cell} name={null} layer={housingLayerOf([cell])} type={type} onClose={nothing} />);

  it.each<[number, DwellingType, string[]]>([
    [3, "all", ["No hay suficientes avisos cerca para dar un precio", "Hay 3 avisos, de este hexágono o de los que lo rodean."]],
    // More than the minimum, but they weigh less than that.
    [8, "apartment", ["Hay 8 avisos de departamentos, de este hexágono o de los que lo rodean. Los de alrededor valen la mitad, y entre todos tienen que sumar 5 o más."]],
    [1, "house", ["No hay suficientes avisos de casas cerca para dar un precio", "Hay 1 aviso de casas, de este hexágono o de los que lo rodean."]],
    [0, "all", ["No hay ninguno en este hexágono ni en los que lo rodean."]],
  ])("with %i listings of %s, says how many there are and that it is not a low price", (count, type, parts) => {
    const text = panel(withoutPrice(CENTRE, count), type);

    for (const part of [...parts, "No quiere decir que el precio sea bajo ni alto."]) expect(text).toContain(part);
    expect(text).not.toContain("US$");
  });

  it("speaks of the weight and the minimum that the Layer was computed with, and of no weight when the neighbors do not count", () => {
    const cell = withoutPrice(CENTRE, 8);
    const withWeights = (neighborRingWeights: number[]) => {
      const layer = housingLayerOf([cell]);
      return read(<HousingCellPanel ref={null} cell={cell} name={null} layer={{ ...layer, parameters: { ...layer.parameters, neighborRingWeights, minWeightedListings: 7.5 } }} type="all" onClose={nothing} />);
    };

    expect(withWeights([0.25])).toContain("Los de alrededor valen el 25 %, y entre todos tienen que sumar 7,5 o más.");
    expect(withWeights([])).not.toContain("alrededor");
  });

  it("explains a non-residential one, with nothing about Incidents", () => {
    const text = panel(withoutPrice(CENTRE, 7, "non_residential"));

    expect(text).toContain("Acá casi no hay viviendas");
    expect(text).toContain("Hay menos de 10 viviendas por km²");
    expect(text).not.toContain("hechos");
  });
});

it("gives a Zone the lowest and the highest price of its Cells", () => {
  const layer = housingLayerOf([priced(CENTRE, 1208), priced(BESIDE, 1720), priced(APART, 2400)]);
  const zone = { band: 1, cells: [CENTRE, BESIDE], outline: OUTLINE };
  const text = read(<HousingZonePanel ref={null} zone={zone} layer={layer} type="all" onOpenCell={nothing} onClose={nothing} />);

  expect(text).toContain("Zona de Franja 1 de 52 hexágonos");
  expect(text).toContain("US$ por m² | 1.208 a 1.720 | Precio pedido de venta de casas y departamentos.");
  expect(text).toContain("Ver el precio de este punto");
});

describe("the block of the prices", () => {
  const block = (layer: Load<HousingCostLayerExport>, type: DwellingType = "all") => (
    <HousingBlock layer={layer} type={type} onTypeChange={nothing} view="cells" onViewChange={nothing} onRetry={nothing} />
  );
  const layer = housingLayerOf([priced(CENTRE, 2100), priced(BESIDE, 1720), priced(APART, 900, { band: 5 })]);

  it("says the prices of each Band, the month and the source, without a link to it", () => {
    const text = read(block({ status: "ready", data: layer }));

    expect(text).toContain("Precio pedido de venta de casas y departamentos, en dólares por m² cubierto (mediana). Avisos activos en diciembre de 2026.");
    expect(text).toMatch(/Franja 5 de 5: [^|]*\.900 \|/);
    expect(text).toMatch(/Franja 4 de 5: [^|]*\.Sin hexágonos \|/);
    expect(text).toMatch(/Franja 1 de 5: [^|]*\.1\.720 a 2\.100 \|/);
    expect(text).toContain(`Fuente: ${SOURCE}.`);
    const markup = renderToStaticMarkup(<HasParts value>{block({ status: "ready", data: layer })}</HasParts>);
    expect(markup.match(/href="[^"]*"/g)).toEqual(['href="/metodologia#costo-de-vivienda"']);
  });

  it("has a single hatch, since its Cells have no Incidents", () => {
    expect(read(block({ status: "ready", data: layer }))).toContain("Datos insuficientes | Sin marca: casi no hay viviendas |");
  });

  it("shows no colours for a type that no Cell has enough listings of", () => {
    const text = read(block({ status: "ready", data: layer }, "apartment"));

    expect(text).toContain("No hay suficientes avisos de departamentos para comparar.");
    expect(text).not.toContain("Franja 1 de 5");
    expect(text).toContain("Tipo de vivienda");
  });

  it("only offers to try again, and the methodology, when the prices cannot be loaded", () => {
    const text = read(block({ status: "failed" }));

    expect(text).toContain("No pudimos cargar los precios.");
    expect(text).toContain("Reintentar");
    expect(text).toContain("Cómo se calcula");
    expect(text).not.toContain("Tipo de vivienda");
  });
});

it("lists the prices without the map, with the others counted and the source", () => {
  const layer = housingLayerOf([priced(CENTRE, 2100), priced(BESIDE, 900, { band: 5, listingCount: 6 }), withoutPrice(APART, 2)]);
  const text = read(<HousingCellList layer={layer} type="all" onTypeChange={nothing} nameOf={(h3) => (h3 === CENTRE ? "Cerca de Roma" : null)} namesStatus={undefined} onSelect={nothing} />);

  expect(text).toContain("Cerca de RomaUS$ 2.100 por m². 12 avisos cuentan.");
  expect(text).toContain("Sin un lugar conocidoUS$ 900 por m². 6 avisos cuentan.");
  expect(text).toContain("1 hexágono no tiene precio: 1 porque no hay suficientes avisos cerca.");
  expect(text).toContain(`Fuente: ${SOURCE}.`);
});

it("does not say that a Cell has no known place while what names it is not loaded", () => {
  const text = read(<HousingCellList layer={housingLayerOf([priced(CENTRE, 2100)])} type="all" onTypeChange={nothing} nameOf={() => null} namesStatus="No pudimos cargar los hechos." onSelect={nothing} />);

  expect(text).toContain("No pudimos cargar los hechos. Hasta que carguen, los hexágonos no dicen cerca de qué están.");
  expect(text).toContain("HexágonoUS$ 2.100 por m²");
  expect(text).not.toContain("Sin un lugar conocido");
});

describe("the credits", () => {
  const sources = [{ attribution: "Whoever made the census", version: "1.3.1" }];

  it("say first where the prices come from, and nothing of Georef, with the prices on the map", () => {
    const text = read(<Attribution sources={sources} layer="housing" prices={housingLayerOf([])} />);

    expect(text).toMatch(/^ ?Precios: avisos publicados en un buscador inmobiliario, diciembre de 2026\. Mapa: © colaboradores de OpenStreetMap/);
    expect(text).toContain("Whoever made the census (1.3.1).");
    expect(text).not.toContain("Georef");
  });

  it("say nothing of prices with the security index", () => {
    const text = read(<Attribution sources={sources} layer="security" prices={undefined} />);

    expect(text).toContain("Georef (CC-BY 4.0)");
    expect(text).not.toContain("Precios");
  });

  it("say both, with the habitability Layer, which is made of the two", () => {
    const text = read(<Attribution sources={sources} layer="habitability" prices={housingLayerOf([])} />);

    expect(text).toMatch(/^ ?Precios: avisos publicados en un buscador inmobiliario, diciembre de 2026\. Ubicaciones: Georef \(CC-BY 4\.0\)/);
  });

  it("do not call made-up listings by the name of the real ones", () => {
    const text = read(<Attribution sources={[]} layer="housing" prices={housingLayerOf([], {}, { listingSource: "synthetic" })} />);

    expect(text).toContain("Precios: avisos inventados para desarrollo, diciembre de 2026.");
    expect(text).not.toContain("buscador");
  });
});
