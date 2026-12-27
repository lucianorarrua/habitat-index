import type { HousingCostCell, HousingCostParameters } from "@habitat/shared";
import { gridDiskDistances } from "h3-js";
import { bandsOf } from "./bands.ts";
import type { LayerGrid } from "./grid.ts";

/** A listing as the index counts it: its price per covered m², in its Cell. */
export type PricedListing = { cell: string; usdPerM2: number };

type Weighted = { value: number; weight: number };

/** To six decimals, so that weights that add up to the minimum on paper reach it here too. */
const rounded = (value: number): number => Math.round(value * 1e6) / 1e6;

const totalWeight = (items: Weighted[]): number => rounded(items.reduce((sum, { weight }) => sum + weight, 0));

/** The value with half of the weight on each side of it; between two of them, the middle point. */
function weightedMedian(items: Weighted[]): number {
  const sorted = items.toSorted((a, b) => a.value - b.value);
  const total = totalWeight(sorted);
  let below = 0;
  for (const [i, { value, weight }] of sorted.entries()) {
    below = rounded(below + weight);
    const twice = rounded(2 * below);
    if (twice > total) return value;
    if (twice === total) return (value + sorted[i + 1]!.value) / 2;
  }
  throw new Error("There is no median of nothing.");
}

/**
 * The housing cost index (Índice de costo de vivienda) of every Cell of `grid`: the median price of the listings in it
 * and in its neighbors, where they weigh less. A Cell under the minimum gets no price and no Band, and does not take
 * part in the scale; neither does a non-residential one, whose listings still count for its neighbors.
 */
export function computeHousingCost({ cells: grid, nonResidential }: LayerGrid, listings: PricedListing[], parameters: HousingCostParameters): HousingCostCell[] {
  const ringWeights = [1, ...parameters.neighborRingWeights];
  const nearby = new Map<string, Weighted[]>([...grid].map((cell) => [cell, []]));
  for (const { cell, usdPerM2 } of listings) {
    gridDiskDistances(cell, ringWeights.length - 1).forEach((ring, distance) => {
      for (const neighbor of ring) nearby.get(neighbor)?.push({ value: usdPerM2, weight: ringWeights[distance]! });
    });
  }

  const medians = new Map<string, number>();
  for (const [h3, near] of nearby) {
    // Rounded before the scale is made, so that two Cells that read the same price share a Band.
    if (!nonResidential.has(h3) && totalWeight(near) >= parameters.minWeightedListings) medians.set(h3, Math.round(weightedMedian(near)));
  }
  const bands = bandsOf([...medians.values()], parameters.bandScale);
  const bandOf = new Map([...medians.keys()].map((h3, i) => [h3, bands[i]!]));

  return [...nearby].map(([h3, near]): HousingCostCell => {
    const medianUsdPerM2 = medians.get(h3);
    if (medianUsdPerM2 !== undefined) return { h3, status: "banded", band: bandOf.get(h3)!, medianUsdPerM2, listingCount: near.length };
    return { h3, status: nonResidential.has(h3) ? "non_residential" : "insufficient_data", band: null, medianUsdPerM2: null, listingCount: near.length };
  });
}
