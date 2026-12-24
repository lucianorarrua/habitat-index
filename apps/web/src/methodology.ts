import { type BandScale, bandCount, dayOf, type SecurityIndexParameters, type SecurityLayerExport } from "@habitat/shared";
import { cellArea, getHexagonAreaAvg } from "h3-js";
import { formatDay } from "./dates.ts";

const twoDecimals = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
const twoDigits = new Intl.NumberFormat("es-AR", { maximumSignificantDigits: 2 });
const oneDecimal = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const list = new Intl.ListFormat("es-AR");

export const formatWeight = (value: number): string => twoDecimals.format(value);
const months = (count: number): string => `${twoDecimals.format(count)} ${count === 1 ? "mes" : "meses"}`;

/** What the methodology page says of the exported Layer, as the visitor reads it: nothing here is written by hand. */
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
  /** The lowest and the highest weighted sum; `undefined` when no Cell has one. */
  range: { from: string; to: string } | undefined;
  cells: { banded: string; insufficient: string; nonResidential: string };
};

export function layerValues({ generatedAt, parameters, cells }: SecurityLayerExport): LayerValues {
  // H3's Cells are not the same size all over the world, so theirs is measured; the average of the world is for a Layer with none.
  const km2 = cells.length > 0 ? cells.reduce((sum, { h3 }) => sum + cellArea(h3, "km2"), 0) / cells.length : getHexagonAreaAvg(parameters.h3Resolution, "km2");
  const sums = cells.flatMap(({ weightedSum }) => weightedSum ?? []);
  const count = (status: SecurityLayerExport["cells"][number]["status"]) => twoDecimals.format(cells.filter((cell) => cell.status === status).length);
  return {
    generatedOn: formatDay(dayOf(generatedAt)),
    cellArea: `${twoDigits.format(km2)}\u00a0km²`,
    cellWidth: widthText(km2),
    neighbors: neighborsText(parameters.neighborRingWeights),
    minData: formatWeight(parameters.minWeightedData),
    halfLife: months(parameters.halfLifeMonths),
    cutoff: months(parameters.cutoffMonths),
    bands: bandsText(parameters.bandScale),
    minDwellings: `${twoDecimals.format(parameters.minDwellingsPerKm2)} por\u00a0km²`,
    range: sums.length > 0 ? { from: oneDecimal.format(Math.min(...sums)), to: oneDecimal.format(Math.max(...sums)) } : undefined,
    cells: { banded: count("banded"), insufficient: count("insufficient_data"), nonResidential: count("non_residential") },
  };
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

const bandsText = (scale: BandScale): string =>
  scale.kind === "quantiles" ? `${bandCount(scale)}, con la misma cantidad de hexágonos` : `${bandCount(scale)}, con cortes en ${cutsText(scale.cuts)}`;

type Example = { ageText: string; ageWeight: number; ringWeight: number };

/** The two Incidents of the page's example whose weights depend on the parameters: an old one, and one in a neighboring Cell. */
export function exampleWeights({ halfLifeMonths, cutoffMonths, neighborRingWeights }: SecurityIndexParameters): { old: Example; neighbor: Example } {
  const age = Math.min(halfLifeMonths, cutoffMonths);
  return {
    old: { ageText: `hace ${months(age)}`, ageWeight: 2 ** (-age / halfLifeMonths), ringWeight: 1 },
    neighbor: { ageText: "hoy", ageWeight: 1, ringWeight: neighborRingWeights[0] ?? 0 },
  };
}
