import { crossLayers, habitabilityScore, type HabitabilityCell, type HousingCostLayerExport, type LayerSource, type Level, LEVELS, type SecurityLayerExport } from "@habitat/shared";
import { findCell } from "./cells.ts";
import type { PaintedLayer } from "./ground-layer.ts";
import { isPriced } from "./housing-cost-layer.ts";
import { countCells } from "./text.ts";
import type { Load } from "./use-export.ts";

export const CROSS_LOADING_MESSAGE = "Cargando los hechos y los precios…";
/** What a visitor reads when any of the two Layers cannot be loaded. */
export const CROSS_LOAD_ERROR_MESSAGE = "No pudimos cargar los datos de hechos y precios.";

/** The two Layers that the habitability one is made of, and what comes of crossing them, Cell by Cell. */
export type Crossed = { security: SecurityLayerExport; housing: HousingCostLayerExport; cells: HabitabilityCell[] };

/** The price is always that of all the dwellings. */
export const crossOf = (security: SecurityLayerExport, housing: HousingCostLayerExport): Crossed => ({
  security,
  housing,
  cells: crossLayers(security, housing.byDwellingType.all),
});

/** The habitability Layer needs both: it fails with any of them, and it is ready with the two. */
export function loadOfBoth(security: Load<SecurityLayerExport>, housing: Load<HousingCostLayerExport>): Load<Crossed> {
  if (security.status === "failed" || housing.status === "failed") return { status: "failed" };
  if (security.status === "loading" || housing.status === "loading") return { status: "loading" };
  return { status: "ready", data: crossOf(security.data, housing.data) };
}

export type CrossedCell = Extract<HabitabilityCell, { status: "banded" }>;

export const isCrossed = (cell: HabitabilityCell): cell is CrossedCell => cell.status === "banded";

/** The levels of the two data of a Cell. */
export type Combination = { incidents: Level; price: Level };

/**
 * The colours of the ground (DESIGN.md, "Los nueve colores del cruce"), by the level of the Incidents and then by that
 * of the price. No text goes on them: on some, neither the light one nor the dark one can be read.
 */
const COLORS: Record<Level, Record<Level, string>> = {
  1: { 1: "#c9d4f2", 2: "#7fc0e6", 3: "#1d7fc0" },
  2: { 1: "#dba6c6", 2: "#7d74a8", 3: "#174a80" },
  3: { 1: "#c0588d", 2: "#7d2f63", 3: "#2a1c45" },
};

export const crossColor = ({ incidents, price }: Combination): string => COLORS[incidents][price];

/** What heads the rows and the columns of the legend. */
export const INCIDENT_LEVELS: Record<Level, string> = { 1: "Menos hechos", 2: "Intermedio", 3: "Más hechos" };
export const PRICE_LEVELS: Record<Level, string> = { 1: "Precio más bajo", 2: "Intermedio", 3: "Más alto" };

const INCIDENTS_PHRASE: Record<Level, string> = { ...INCIDENT_LEVELS, 2: "Nivel intermedio de hechos" };
const PRICE_PHRASE: Record<Level, string> = { 1: "precio más bajo", 2: "precio intermedio", 3: "precio más alto" };

/** "Menos hechos y precio más alto": what a colour means, which describes the data and never judges a place. */
export const crossPhrase = ({ incidents, price }: Combination): string => `${INCIDENTS_PHRASE[incidents]} y ${PRICE_PHRASE[price]}`;

/** Every combination, in the order of the legend: row by row. */
export const COMBINATIONS: Combination[] = LEVELS.flatMap((incidents) => LEVELS.map((price) => ({ incidents, price })));

export const combinationOf = ({ incidents, price }: CrossedCell): Combination => ({ incidents: incidents.level, price: price.level });

export const colorOfCross = (cell: HabitabilityCell): string | null => (isCrossed(cell) ? crossColor(combinationOf(cell)) : null);

/** How much the price weighs in the score (Puntaje), from 0 to 100. The Incidents are the rest. */
export type PriceWeight = { priceWeight: number };

export const DEFAULT_PRICE_WEIGHT = 50;

/** Both weights as a visitor reads them: "70%" and "30%". */
export const weightsOf = (priceWeight: number) => ({ incidents: `${100 - priceWeight}%`, price: `${priceWeight}%` });

/** "78 de 100". */
export const scoreText = (score: number): string => `${Math.round(score)} de 100`;

/** The Layer as the map draws it. It has no Zones, which join Cells of one Band. */
export const paintCross = ({ security, cells }: Crossed): PaintedLayer => ({
  parameters: security.parameters,
  cells: cells.map((cell) => ({ h3: cell.h3, status: cell.status, color: colorOfCross(cell) })),
  zones: [],
});

/** What a visitor reads when no Cell has both data; nothing when some does. */
export const noCrossMessage = ({ cells }: Crossed): string | undefined => (cells.some(isCrossed) ? undefined : "Ningún hexágono tiene los dos datos para cruzar.");

/** "72 hexágonos con los dos datos". */
export function crossedCellsText({ cells }: Crossed): string {
  const count = cells.filter(isCrossed).length;
  return `${count === 0 ? "Ningún hexágono" : countCells(count)} con los dos datos`;
}

/** How many Cells are out of the crossing: by which datum they lack, and those with hardly any dwellings. */
export function countOut(cells: Crossed["cells"]) {
  const lacking = cells.filter(({ status }) => status === "insufficient_data");
  return {
    withoutIncidents: lacking.filter(({ incidents, price }) => !incidents && price).length,
    withoutPrice: lacking.filter(({ incidents, price }) => incidents && !price).length,
    withoutBoth: lacking.filter(({ incidents, price }) => !incidents && !price).length,
    nonResidential: cells.filter(({ status }) => status === "non_residential").length,
  };
}

/** The Cells for whoever cannot use the map: by combination, each from the lowest price to the highest, and how many are out. */
export function listCross({ security, housing, cells }: Crossed, priceWeight: number) {
  const both = cells
    .filter(isCrossed)
    .flatMap((cell) => {
      const incidents = findCell(security, cell.h3);
      const price = findCell(housing.byDwellingType.all, cell.h3);
      const score = habitabilityScore(cell, priceWeight);
      return incidents && price && isPriced(price) && score !== null ? [{ h3: cell.h3, combination: combinationOf(cell), score, securityBand: incidents.band, price }] : [];
    })
    .sort((a, b) => a.price.medianUsdPerM2 - b.price.medianUsdPerM2);
  return {
    groups: COMBINATIONS.map((combination) => ({
      combination,
      cells: both.filter((cell) => cell.combination.incidents === combination.incidents && cell.combination.price === combination.price),
    })),
    ...countOut(cells),
  };
}

/** The sources to credit of the two Layers, without repeating those that both are made with. */
export function sourcesOfBoth({ security, housing }: Crossed): LayerSource[] {
  const sources = [...security.sources, ...housing.sources];
  return sources.filter(({ id, version }, i) => sources.findIndex((other) => other.id === id && other.version === version) === i);
}
