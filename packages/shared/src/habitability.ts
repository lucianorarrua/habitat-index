import type { HousingCostMap } from "./housing-cost-layer-schema.ts";
import type { CellStatus, SecurityLayerExport } from "./security-layer-schema.ts";

/** The levels (Niveles) that the values of each Layer are split into to cross them, from 1, that of the lowest ones. */
export const LEVELS = [1, 2, 3] as const;
export type Level = (typeof LEVELS)[number];

/** Where the value of a Cell is among those of its whole Layer, whichever of its Cells have the other datum. */
export type Standing = {
  /** The share of the values under it, from 0 to 1, where those equal to it count half. A higher value has a higher one. */
  percentile: number;
  /** The third that the percentile falls in. */
  level: Level;
};

/** What a Cell (Celda) has of the habitability index (Índice de habitabilidad): each of its two data, or `null` for the one it lacks. */
export type HabitabilityCell =
  /** With a Band in both Layers: only these are crossed. */
  | { h3: string; status: Extract<CellStatus, "banded">; incidents: Standing; price: Standing }
  | { h3: string; status: Extract<CellStatus, "insufficient_data">; incidents: Standing | null; price: Standing | null }
  | { h3: string; status: Extract<CellStatus, "non_residential">; incidents: null; price: null };

/**
 * The habitability index: crosses, Cell by Cell, the security Layer with the prices of a type of dwelling. In both,
 * higher is more: more Incidents nearby or worse ones, and a higher price.
 */
export function crossLayers(security: Pick<SecurityLayerExport, "cells">, prices: Pick<HousingCostMap, "cells">): HabitabilityCell[] {
  const incidentsOf = standings(security.cells.map(({ h3, weightedSum }) => [h3, weightedSum]));
  const priceOf = standings(prices.cells.map(({ h3, medianUsdPerM2 }) => [h3, medianUsdPerM2]));
  return security.cells.map(({ h3, status }) => {
    if (status === "non_residential") return { h3, status, incidents: null, price: null };
    const [incidents, price] = [incidentsOf.get(h3) ?? null, priceOf.get(h3) ?? null];
    return incidents && price ? { h3, status: "banded", incidents, price } : { h3, status: "insufficient_data", incidents, price };
  });
}

/** The standing of each Cell with a value. Equal values share theirs: that of the middle of their group, as their Band does. */
function standings(values: [h3: string, value: number | null][]): Map<string, Standing> {
  const sorted = values.flatMap(([h3, value]) => (value === null ? [] : [{ h3, value }])).sort((a, b) => a.value - b.value);
  const byCell = new Map<string, Standing>();
  for (let start = 0; start < sorted.length; ) {
    let end = start;
    while (sorted[end]?.value === sorted[start]!.value) end += 1;
    // Twice the middle position, a whole number, so that no rounding moves a value to another third.
    const doubled = start + end;
    const standing: Standing = { percentile: doubled / (2 * sorted.length), level: LEVELS[Math.floor((doubled * LEVELS.length) / (2 * sorted.length))]! };
    for (const { h3 } of sorted.slice(start, end)) byCell.set(h3, standing);
    start = end;
  }
  return byCell;
}

/**
 * The score (Puntaje) of a Cell, from 0 to 100 and not rounded, or `null` when it lacks any of its two data. It is the
 * average of both percentiles turned around, so that fewer Incidents and a lower price add more. `priceWeight` is how
 * much of it the price is, from 0 to 100; the Incidents are the rest.
 */
export function habitabilityScore({ incidents, price }: HabitabilityCell, priceWeight: number): number | null {
  if (!incidents || !price) return null;
  return 100 - ((100 - priceWeight) * incidents.percentile + priceWeight * price.percentile);
}

/** A Cell with both data, and its score, not rounded. */
export type ScoredCell = { cell: Extract<HabitabilityCell, { status: "banded" }>; score: number };

/**
 * The `count` Cells with the highest score, from the highest, or as many as have one. Equal scores go by the index of the
 * Cell, which says nothing of the place, so that their order is always the same.
 */
export function topCells(cells: readonly HabitabilityCell[], priceWeight: number, count: number): ScoredCell[] {
  return cells
    .flatMap((cell) => {
      const score = habitabilityScore(cell, priceWeight);
      return cell.status === "banded" && score !== null ? [{ cell, score }] : [];
    })
    .sort((a, b) => comparable(b.score) - comparable(a.score) || (a.cell.h3 < b.cell.h3 ? -1 : 1))
    .slice(0, count);
}

/** Without the last decimals, where the arithmetic makes two equal scores differ. */
const comparable = (score: number): number => Math.round(score * 1e9);
