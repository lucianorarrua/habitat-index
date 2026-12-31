import type { HousingCostParameters } from "@habitat/shared";
import { bandingOf } from "./bands.ts";
import type { LayerGrid } from "./grid.ts";
import { computeHousingCost, medianPrice, nearbyListings, type PricedListing, type WeightedPrice } from "./housing-cost.ts";
import { randomFrom } from "./random.ts";

/** How many times the listings of each Cell are drawn again. */
export const DRAWS = 1000;

/** A Cell is stable when at least this part of its draws stays within `MAX_BANDS_AWAY` of its Band (ADR 0007). */
const MIN_CLOSE_DRAWS_SHARE = 0.9;
const MAX_BANDS_AWAY = 1;

/** Any would do, as long as it stays the same: the same listings give the same draws. */
const SEED = 83;

/** The Cells with a price under a minimum of listings, and how many of them are stable. */
export type PriceStability = { minimum: number; priced: number; stable: number };

/** The median of `DRAWS` draws of as many listings as there are, with replacement, each one with the weight of its ring. */
function drawnMedians(near: WeightedPrice[], random: () => number): number[] {
  return Array.from({ length: DRAWS }, () => medianPrice(near.map(() => near[Math.floor(random() * near.length)]!)));
}

/**
 * For each minimum of listings, how many Cells have a price and how many of those would keep their Band, or move only
 * to the next one, if their listings had been others like them. The scale is always that of the Layer computed with that
 * minimum. The draws of a Cell are the same for every minimum, so that only the minimum tells them apart.
 */
export function measureStability(grid: LayerGrid, listings: PricedListing[], parameters: HousingCostParameters, minimums: readonly number[]): PriceStability[] {
  const random = randomFrom(SEED);
  const nearby = nearbyListings(grid, listings, parameters);
  const drawn = new Map<string, number[]>();
  const drawsOf = (h3: string): number[] => {
    const medians = drawn.get(h3) ?? drawnMedians(nearby.get(h3)!, random);
    drawn.set(h3, medians);
    return medians;
  };

  return minimums.map((minimum) => {
    const priced = computeHousingCost(grid, listings, { ...parameters, minWeightedListings: minimum }).filter((cell) => cell.status === "banded");
    const bandOf = bandingOf(priced.map(({ medianUsdPerM2 }) => medianUsdPerM2), parameters.bandScale);
    const stable = priced.filter(({ h3, band }) => {
      const close = drawsOf(h3).filter((median) => Math.abs(bandOf(median) - band) <= MAX_BANDS_AWAY).length;
      return close >= DRAWS * MIN_CLOSE_DRAWS_SHARE;
    });
    return { minimum, priced: priced.length, stable: stable.length };
  });
}
