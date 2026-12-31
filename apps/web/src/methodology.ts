import { type BandScale, bandCount, type CellStatus, dayOf, DWELLING_TYPES, type DwellingType, type HousingCostLayerExport, type Level, LEVELS, type SecurityIndexParameters, type SecurityLayerExport, weightAtAge } from "@habitat/shared";
import { cellArea, getHexagonAreaAvg } from "h3-js";
import { isBanded, weightedSumRange } from "./cells.ts";
import { formatDay, formatMonth } from "./dates.ts";
import { type Crossed, listCross } from "./habitability.ts";
import { isPriced, priceRangeText } from "./housing-cost-layer.ts";
import { sumRangeText } from "./text.ts";

const twoDecimals = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
const twoDigits = new Intl.NumberFormat("es-AR", { maximumSignificantDigits: 2 });
const list = new Intl.ListFormat("es-AR");

export const formatWeight = (value: number): string => twoDecimals.format(value);
const months = (count: number): string => `${twoDecimals.format(count)} ${count === 1 ? "mes" : "meses"}`;

/** What the methodology page says of the exported security Layer, as the visitor reads it: nothing here is written by hand. */
export type LayerValues = {
  generatedOn: string;
  cellArea: string;
  cellWidth: string;
  neighbors: string;
  minData: string;
  halfLife: string;
  cutoff: string;
  bands: string;
  minDwellings: string;
  /** How far from its neighborhood's point an Incident known only by it counts; `undefined` when it does not. */
  neighborhoodRadius: string | undefined;
  /** The lowest and the highest weighted sum; `undefined` when no Cell has one. */
  range: string | undefined;
  cells: { banded: string; insufficient: string; nonResidential: string };
};

export function layerValues(layer: SecurityLayerExport): LayerValues {
  const { generatedAt, parameters, cells } = layer;
  const range = weightedSumRange(layer);
  const count = (status: CellStatus) => twoDecimals.format(cells.filter((cell) => cell.status === status).length);
  return {
    generatedOn: formatDay(dayOf(generatedAt)),
    ...cellSize(cells, parameters.h3Resolution),
    neighbors: neighborsText(parameters.neighborRingWeights),
    minData: formatWeight(parameters.minWeightedData),
    halfLife: months(parameters.halfLifeMonths),
    cutoff: months(parameters.cutoffMonths),
    bands: bandsText(parameters.bandScale),
    minDwellings: densityText(parameters.minDwellingsPerKm2),
    neighborhoodRadius: parameters.neighborhoodRadiusMeters === 0 ? undefined : `${twoDecimals.format(parameters.neighborhoodRadiusMeters)}\u00a0m`,
    range: range && sumRangeText(...range),
    cells: { banded: count("banded"), insufficient: count("insufficient_data"), nonResidential: count("non_residential") },
  };
}

/** What the page says of the exported housing cost Layer. */
export type HousingValues = {
  month: string;
  cellArea: string;
  neighbors: string;
  minListings: string;
  minPrice: string;
  maxPrice: string;
  bands: string;
  minDwellings: string;
  /** How many Cells have a price, for each type of dwelling. */
  priced: Record<DwellingType, string>;
};

export function housingValues({ month, parameters, byDwellingType }: HousingCostLayerExport): HousingValues {
  const priced = DWELLING_TYPES.map((type) => [type, twoDecimals.format(byDwellingType[type].cells.filter(({ status }) => status === "banded").length)]);
  return {
    month: formatMonth(month),
    cellArea: cellSize(byDwellingType.all.cells, parameters.h3Resolution).cellArea,
    neighbors: neighborsText(parameters.neighborRingWeights),
    minListings: formatWeight(parameters.minWeightedListings),
    minPrice: twoDecimals.format(parameters.minUsdPerM2),
    maxPrice: twoDecimals.format(parameters.maxUsdPerM2),
    bands: bandsText(parameters.bandScale),
    minDwellings: densityText(parameters.minDwellingsPerKm2),
    priced: Object.fromEntries(priced) as Record<DwellingType, string>,
  };
}

/** What the page says of the two exported Layers once crossed. */
export type CrossValues = {
  cutoff: string;
  month: string;
  /** From what value to what value each level goes, among all the Cells with that datum. */
  incidentLevels: Record<Level, string>;
  priceLevels: Record<Level, string>;
  /** How many Cells have both data, how many lack which, and how many are out for having hardly any dwellings. */
  cells: Record<"crossed" | "withoutIncidents" | "withoutPrice" | "withoutBoth" | "nonResidential", string>;
};

export function crossValues(crossed: Crossed): CrossValues {
  const { security, housing, cells } = crossed;
  const incidentLevelOf = new Map(cells.map(({ h3, incidents }) => [h3, incidents?.level]));
  const priceLevelOf = new Map(cells.map(({ h3, price }) => [h3, price?.level]));
  const sums = security.cells.filter(isBanded).map(({ h3, weightedSum }) => ({ level: incidentLevelOf.get(h3), value: weightedSum }));
  const prices = housing.byDwellingType.all.cells.filter(isPriced).map(({ h3, medianUsdPerM2 }) => ({ level: priceLevelOf.get(h3), value: medianUsdPerM2 }));
  const { groups, withoutIncidents, withoutPrice, withoutBoth, nonResidential } = listCross(crossed);
  return {
    cutoff: months(security.parameters.cutoffMonths),
    month: formatMonth(housing.month),
    incidentLevels: levelRanges(sums, sumRangeText),
    priceLevels: levelRanges(prices, priceRangeText),
    cells: {
      crossed: twoDecimals.format(groups.reduce((sum, group) => sum + group.cells.length, 0)),
      withoutIncidents: twoDecimals.format(withoutIncidents),
      withoutPrice: twoDecimals.format(withoutPrice),
      withoutBoth: twoDecimals.format(withoutBoth),
      nonResidential: twoDecimals.format(nonResidential),
    },
  };
}

/** With few Cells, or many with the same value, a level may have none. */
function levelRanges(cells: { level: Level | undefined; value: number }[], rangeText: (lowest: number, highest: number) => string): Record<Level, string> {
  const ranges = LEVELS.map((level) => {
    const values = cells.filter((cell) => cell.level === level).map(({ value }) => value);
    return [level, values.length > 0 ? rangeText(Math.min(...values), Math.max(...values)) : "ninguno"];
  });
  return Object.fromEntries(ranges) as Record<Level, string>;
}

const densityText = (dwellings: number): string => `${twoDecimals.format(dwellings)} por\u00a0km²`;

/** H3's Cells are not the same size all over the world, so theirs is measured; the average of the world is for a Layer with none. */
function cellSize(cells: readonly { h3: string }[], resolution: number): { cellArea: string; cellWidth: string } {
  const km2 = cells.length > 0 ? cells.reduce((sum, { h3 }) => sum + cellArea(h3, "km2"), 0) / cells.length : getHexagonAreaAvg(resolution, "km2");
  return { cellArea: `${twoDigits.format(km2)}\u00a0km²`, cellWidth: widthText(km2) };
}

/** From one side of a hexagon to the opposite one. */
function widthText(km2: number): string {
  const km = Math.sqrt((2 * km2) / Math.sqrt(3));
  return km < 1 ? `${twoDigits.format(km * 1000)}\u00a0m` : `${twoDigits.format(km)}\u00a0km`;
}

function neighborsText(weights: number[]): string {
  if (weights.length === 0) return "0";
  if (weights.length === 1) return formatWeight(weights[0]!);
  return list.format(weights.map((weight, i) => `${formatWeight(weight)} en el anillo ${i + 1}`));
}

export const cutsText = (cuts: number[]): string => list.format(cuts.map(formatWeight));

/** The percentages of the Cells that some Bands take, in their order. */
export const sharesText = (shares: number[]): string => list.format(shares.map((share) => `${share}\u00a0%`));

function bandsText(scale: BandScale): string {
  const count = bandCount(scale);
  if (scale.kind === "quantiles") return `${count}, con la misma cantidad de hexágonos, o casi`;
  return scale.kind === "shares" ? `${count}, desde la 1: ${sharesText(scale.shares)} de los hexágonos` : `${count}, con cortes en ${cutsText(scale.cuts)}`;
}

/** How the Cells are split into Bands, as the page explains it. */
export function splitText(scale: BandScale | undefined): string {
  if (scale?.kind === "cuts") return `Los hexágonos se reparten en grupos según cortes fijos de la Suma ponderada: ${cutsText(scale.cuts)}.`;
  const ordered = "Los hexágonos se ordenan por su Suma ponderada y se reparten en grupos";
  if (scale?.kind !== "shares") return `${ordered}${scale ? " con la misma cantidad de hexágonos, o casi" : ""}.`;
  const [first, ...others] = scale.shares;
  return `${ordered}: el primero es el ${first}\u00a0% con las sumas más altas, y los que siguen tienen el ${sharesText(others)}.`;
}

type Example = { ageText: string; ageWeight: number; ringWeight: number };

/** The two Incidents of the page's example whose weights depend on the parameters: an old one, and one in a neighboring Cell. */
export function exampleWeights({ halfLifeMonths, cutoffMonths, neighborRingWeights }: SecurityIndexParameters): { old: Example; neighbor: Example } {
  const age = Math.min(halfLifeMonths, cutoffMonths);
  return {
    old: { ageText: `hace ${months(age)}`, ageWeight: weightAtAge(age, halfLifeMonths), ringWeight: 1 },
    neighbor: { ageText: "hoy", ageWeight: 1, ringWeight: neighborRingWeights[0] ?? 0 },
  };
}
