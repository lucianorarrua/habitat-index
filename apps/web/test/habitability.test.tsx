import type { HousingCostCell, HousingCostLayerExport, SecurityCell, SecurityLayerExport } from "@habitat/shared";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findCell } from "../src/cells.ts";
import { cellFeatures } from "../src/ground-layer.ts";
import { type Crossed, crossedCellsText, crossOf, loadOfBoth, paintCross, sourcesOfBoth } from "../src/habitability.ts";
import { HabitabilityBlock } from "../src/habitability-block.tsx";
import { HabitabilityCellList } from "../src/habitability-cell-list.tsx";
import { HabitabilityCellPanel } from "../src/habitability-cell-panel.tsx";
import { LOAD_ERROR_MESSAGE } from "../src/incidents.ts";
import { HasParts } from "../src/methodology-link.tsx";
import type { Load } from "../src/use-export.ts";
import { housingLayerOf, priced, withoutPrice } from "./housing-fixture.ts";
import { banded, layerOf, withoutBand } from "./layer-fixture.ts";
import { read as readMarkup } from "./read-markup.ts";

const [A, B, C, D, E] = ["88b24d36e7fffff", "88b24d36e3fffff", "88b24d3447fffff", "88b24d36e1fffff", "88b24d36ebfffff"] as const;
const read = (node: Parameters<typeof readMarkup>[0]) => readMarkup(node).replaceAll("\u00a0", " ");
const nothing = () => {};

type BlockProps = ComponentProps<typeof HabitabilityBlock>;
const BLOCK: Omit<BlockProps, "load"> = { priceWeight: 50, onPriceWeightChange: nothing, onRetry: nothing, nameOf: () => null, namesStatus: undefined, chosen: undefined, onSelect: nothing };

const crossed = (security: SecurityCell[], prices: HousingCostCell[]): Crossed => crossOf(layerOf(security), housingLayerOf(prices));

/** `A` has the fewest Incidents and the highest price; `C`, the opposite; `B` is in the middle of both. `D` has no price and `E` hardly any dwellings. */
const CROSSED = crossed(
  [banded(A, { band: 5, weightedSum: 3 }), banded(B, { band: 3, weightedSum: 9 }), banded(C, { band: 1, weightedSum: 40 }), withoutBand(D, "insufficient_data", 2, 1), withoutBand(E, "non_residential")],
  [priced(A, 2100, { band: 1 }), priced(B, 1208, { band: 3 }), priced(C, 900, { band: 5 }), withoutPrice(D, 3), withoutPrice(E, 0, "non_residential")],
);

it("paints each Cell with the colour of its two levels, and hatches the ones that lack a datum with no crossed hatch", () => {
  // The colours of DESIGN.md, "Los nueve colores del cruce".
  expect(cellFeatures(paintCross(CROSSED)).features.map(({ properties }) => properties)).toEqual([
    { status: "banded", color: "#1d7fc0" },
    { status: "banded", color: "#7d74a8" },
    { status: "banded", color: "#c0588d" },
    { status: "insufficient_data", hatch: "plain" },
  ]);
});

describe("the panel of a Cell in the crossing", () => {
  const panel = (h3: string, of = CROSSED, priceWeight = 50) => read(<HabitabilityCellPanel ref={null} cell={findCell(of, h3)!} name="Cerca de Roma" crossed={of} priceWeight={priceWeight} onClose={nothing} />);

  it("says the combination, both Bands and the price", () => {
    const text = panel(A);

    expect(text).toContain("Hechos y precioCerca de Roma");
    expect(text).toContain("Menos hechos y precio más alto | ");
    expect(text).toContain("Hechos | Franja 5 de 5 | Entre las partes de Gran Santa Fe con menos hechos publicados, o más leves. |");
    expect(text).toContain("Precio | Franja 1 de 5 | Entre las partes de Gran Santa Fe con el precio más alto. US$ 2.100 por m², con casas y departamentos. |");
    expect(text).toContain("Fuente de los precios: avisos publicados en un buscador inmobiliario.");
    expect(panel(B)).toContain("Nivel intermedio de hechos y precio intermedio | ");
  });

  it("says the score with its scale and the chosen weight", () => {
    // `A` has the fewest Incidents of three Cells (83,3 without the price) and the highest price (16,7 on its own).
    const note = "Más alto es menos hechos y precio más bajo, según el peso que elegiste";
    expect(panel(A)).toContain(`Puntaje | 50 de 100 | ${note}: hechos 50%, precio 50%. |`);
    expect(panel(A, CROSSED, 0)).toContain(`Puntaje | 83 de 100 | ${note}: hechos 100%, precio 0%. |`);
    expect(panel(A, CROSSED, 100)).toContain(`Puntaje | 17 de 100 | ${note}: hechos 0%, precio 100%. |`);
  });

  it.each<[string, SecurityCell, HousingCostCell, string[]]>([
    ["Falta el dato de precio", banded(A, { band: 1 }), withoutPrice(A), ["Hechos | Franja 1 de 5", "Precio | Sin franja | No hay suficientes avisos cerca para dar un precio."]],
    ["Falta el dato de hechos", withoutBand(A, "insufficient_data", 1), priced(A, 900), ["Hechos | Sin franja | No hay suficientes hechos publicados cerca para comparar.", "US$ 900 por m²"]],
    ["Falta el dato de hechos", withoutBand(A, "insufficient_data", 1, 1), priced(A, 900), ["Hechos | Sin franja | Hubo hechos, faltan datos para compararlo."]],
    ["Faltan los dos datos: hechos y precio", withoutBand(A, "insufficient_data"), withoutPrice(A), ["Hechos | Sin franja", "Precio | Sin franja"]],
  ])("says «%s», and why, and shows the other", (title, security, price, parts) => {
    const text = panel(A, crossed([security], [price]));

    for (const part of [`${title} | `, "Sin los dos datos, este hexágono no entra en el cruce ni lleva puntaje.", ...parts]) expect(text).toContain(part);
    expect(text).not.toContain("Puntaje");
  });

  it("explains a non-residential one without any of the data", () => {
    const text = panel(E);

    expect(text).toContain("Acá casi no hay viviendas");
    expect(text).not.toContain("Franja");
    expect(text).not.toContain("Puntaje");
  });
});

describe("the block of the crossing", () => {
  const block = (load: Load<Crossed>, props: Partial<BlockProps> = {}) => <HabitabilityBlock {...BLOCK} load={load} priceWeight={30} {...props} />;
  const ready = (props: Partial<BlockProps> = {}, data = CROSSED) => block({ status: "ready", data }, props);

  it("says with words each level, what the hatch means, and what is crossed", () => {
    const text = read(block({ status: "ready", data: CROSSED }));

    expect(text).toContain("Precio más bajo | Intermedio | Más alto |");
    expect(text).toContain("Menos hechos y precio más bajo | Menos hechos y precio intermedio | Menos hechos y precio más alto |");
    expect(text).toContain("Falta el dato de hechos o de precio | Sin marca: casi no hay viviendas |");
    expect(text).toContain("con los hechos de los últimos 24 meses y los avisos activos en diciembre de 2026.");
    expect(text).not.toContain("Datos insuficientes");
  });

  it("chooses the weight with a slider that says both, and that the colours stay", () => {
    const markup = renderToStaticMarkup(block({ status: "ready", data: CROSSED }));

    expect(markup).toMatch(/<input[^>]* type="range"[^>]* aria-valuetext="Hechos 70%, precio 30%"/);
    expect(read(block({ status: "ready", data: CROSSED }))).toContain("Los colores del mapa no cambian.");
  });

  it("shows no colours when no Cell has both data", () => {
    const text = read(block({ status: "ready", data: crossed([banded(A)], [withoutPrice(A)]) }));

    expect(text).toContain("Ningún hexágono tiene los dos datos para cruzar.");
    expect(text).not.toContain("Intermedio");
    expect(text).not.toContain("Qué pesa más");
    expect(text).not.toContain("Hexágonos con más puntaje");
  });

  it("ranks the Cells with both data by their score, each with its place, its name and its combination", () => {
    const nameOf = (h3: string) => (h3 === A ? "Cerca de Roma" : h3 === B ? "Cerca de Candioti" : null);

    // Of three Cells, with the Incidents alone: 83,3, 50 and 16,7.
    expect(read(ready({ priceWeight: 0, nameOf }))).toContain(
      "Hexágonos con más puntaje | Según el peso que elegiste. Al tocar uno, se ve en el mapa. | " +
        "1. Cerca de Roma. Puntaje: 83 de 100. Menos hechos y precio más alto | " +
        "2. Cerca de Candioti. Puntaje: 50 de 100. Nivel intermedio de hechos y precio intermedio | " +
        "3. Sin un lugar conocido. Puntaje: 17 de 100. Más hechos y precio más bajo | ",
    );
    const byPrice = read(ready({ priceWeight: 100, nameOf }));
    expect(byPrice).toContain("1. Sin un lugar conocido. Puntaje: 83 de 100. Más hechos y precio más bajo |");
    expect(byPrice).toContain("3. Cerca de Roma.");
  });

  it("ranks no more than ten", () => {
    const ids = Array.from({ length: 12 }, (_, i) => `cell-${i}`);
    const data = crossed(ids.map((h3, i) => banded(h3, { weightedSum: i + 1 })), ids.map((h3) => priced(h3, 900)));
    const text = read(ready({}, data));

    expect(text).toContain("10. Sin un lugar conocido.");
    expect(text).not.toContain("11. ");
  });

  it("marks the chosen Cell in the ranking, and no other", () => {
    const rows = renderToStaticMarkup(ready({ chosen: B })).match(/<button[^>]*data-ranked[^>]*>/g)!;

    expect(rows).toHaveLength(3);
    expect(rows.filter((row) => row.includes('aria-current="true"'))).toEqual([expect.stringContaining(`data-ranked="${B}"`)]);
  });

  it("says why the Cells have no name while the Incidents are not loaded", () => {
    const text = read(ready({ namesStatus: "Cargando hechos…" }));

    expect(text).toContain("Cargando hechos… Hasta que carguen, los hexágonos no dicen cerca de qué están.");
    expect(text).toContain("1. Hexágono. ");
    expect(text).not.toContain("Reintentar");
  });

  it("offers to load the Incidents again when they cannot be loaded, as its text asks for", () => {
    const text = read(ready({ namesStatus: LOAD_ERROR_MESSAGE, onRetryNames: nothing }));

    expect(text).toContain("No pudimos cargar los hechos. Probá de nuevo. Hasta que carguen, los hexágonos no dicen cerca de qué están. | Reintentar");
  });

  it("only offers to try again when any of the two cannot be loaded", () => {
    const text = read(block({ status: "failed" }));

    expect(text).toContain("No pudimos cargar los datos de hechos y precios.");
    expect(text).toContain("Reintentar");
    expect(text).not.toContain("Intermedio");
  });
});

it("lists the Cells by combination in the order of the legend, and says why the others are out", () => {
  const text = read(<HabitabilityCellList crossed={CROSSED} priceWeight={0} nameOf={(h3) => (h3 === A ? "Cerca de Roma" : null)} namesStatus={undefined} onSelect={nothing} />);

  expect(text).toContain("Menos hechos y precio más alto | Cerca de RomaPuntaje: 83 de 100. Seguridad: Franja 5 de 5. Costo: Franja 1 de 5, US$ 2.100 por m². |");
  expect(text).toContain("El puntaje es con el peso elegido: hechos 100%, precio 0%.");
  const order = ["Menos hechos y precio más bajo", "Menos hechos y precio más alto", "Nivel intermedio de hechos y precio intermedio", "Más hechos y precio más bajo", "Más hechos y precio más alto"].map((title) => text.indexOf(`${title} |`));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(order[0]).toBeGreaterThan(-1);
  expect(text).toContain("2 hexágonos no entran en el cruce: 1 porque faltan los dos datos y 1 porque casi no hay viviendas.");
});

it("never judges a place", () => {
  const all = [
    <HabitabilityBlock {...BLOCK} load={{ status: "ready", data: CROSSED }} />,
    <HabitabilityCellList crossed={CROSSED} priceWeight={50} nameOf={() => null} namesStatus={undefined} onSelect={nothing} />,
    ...[A, B, C, D, E].map((h3) => <HabitabilityCellPanel ref={null} cell={findCell(CROSSED, h3)!} name={null} crossed={CROSSED} priceWeight={50} onClose={nothing} />),
  ].map(read).join(" ");

  expect(all).not.toMatch(/\b(segur[ao]s?|car[ao]s?|barat[ao]s?|peligros[ao]s?|mejor|peor|conviene|recomend\w*)\b/i);
});

it("counts how many Cells have both data", () => {
  expect(crossedCellsText(CROSSED)).toBe("3 hexágonos con los dos datos");
  expect(crossedCellsText(crossed([banded(A)], [priced(A, 900)]))).toBe("1 hexágono con los dos datos");
  expect(crossedCellsText(crossed([banded(A)], [withoutPrice(A)]))).toBe("Ningún hexágono con los dos datos");
});

describe("waiting for the two Layers", () => {
  const security: Load<SecurityLayerExport> = { status: "ready", data: layerOf([]) };
  const housing: Load<HousingCostLayerExport> = { status: "ready", data: housingLayerOf([]) };

  it("fails when any of them does, and is ready only with both", () => {
    expect(loadOfBoth(security, housing).status).toBe("ready");
    expect(loadOfBoth(security, { status: "loading" }).status).toBe("loading");
    expect(loadOfBoth({ status: "loading" }, { status: "failed" }).status).toBe("failed");
    expect(loadOfBoth({ status: "failed" }, housing).status).toBe("failed");
  });
});

it("leads to its own part of the methodology from the legend, the panel and the list", () => {
  for (const node of [
    <HabitabilityBlock {...BLOCK} load={{ status: "ready", data: CROSSED }} />,
    <HabitabilityCellPanel ref={null} cell={findCell(CROSSED, A)!} name={null} crossed={CROSSED} priceWeight={50} onClose={nothing} />,
    <HabitabilityCellList crossed={CROSSED} priceWeight={50} nameOf={() => null} namesStatus={undefined} onSelect={nothing} />,
  ]) {
    const links = [...renderToStaticMarkup(<HasParts value>{node}</HasParts>).matchAll(/<a href="([^"]*)"[^>]*>([^<]*)/g)].map(([, href, text]) => [href, text]);
    expect(links).toEqual([["/metodologia#habitabilidad", "Cómo se calcula"]]);
  }
});

it("credits once a source that the two Layers are made with, unless they used other versions of it", () => {
  const census = (version: string) => ({ id: "census", name: "Census", attribution: "Whoever made the census", version });
  const sourcesWith = (version: string) => sourcesOfBoth(crossOf(layerOf([], { sources: [census("1")] }), housingLayerOf([], {}, { sources: [census(version)] })));

  expect(sourcesWith("1")).toHaveLength(1);
  expect(sourcesWith("2")).toHaveLength(2);
});
