import { crossLayers, habitabilityScore, type HabitabilityCell, type HousingCostCell, type SecurityCell } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { priced, withoutPrice } from "./housing-fixture.ts";
import { banded, withoutBand } from "./layer-fixture.ts";

const cross = (security: SecurityCell[], prices: HousingCostCell[]) => crossLayers({ cells: security }, { cells: prices });
const idsOf = (count: number) => Array.from({ length: count }, (_, i) => `cell-${i}`);

/** Every Cell with both data: these weighted sums and these prices, one of each per Cell. */
const crossValues = (sums: number[], prices: number[]) => {
  const ids = idsOf(sums.length);
  return cross(ids.map((h3, i) => banded(h3, { weightedSum: sums[i]! })), ids.map((h3, i) => priced(h3, prices[i]!)));
};
const levelsOf = (cells: HabitabilityCell[]) => cells.map(({ incidents, price }) => [incidents?.level, price?.level]);

describe("crossing the Incidents and the price of each Cell", () => {
  it("splits each Layer in thirds, from the lowest values to the highest, each on its own", () => {
    const cells = crossValues([9, 2, 30, 4, 50, 11], [900, 2000, 700, 1500, 800, 1000]);

    expect(levelsOf(cells)).toEqual([[2, 2], [1, 3], [3, 1], [1, 3], [3, 1], [2, 2]]);
    expect(cells.every(({ status }) => status === "banded")).toBe(true);
  });

  it("gives equal values one level and one percentile, that of the middle of their group", () => {
    const cells = crossValues([5, 5, 5, 8], [700, 900, 900, 900]);

    expect(levelsOf(cells)).toEqual([[2, 1], [2, 2], [2, 2], [3, 2]]);
    expect(cells.map(({ incidents }) => incidents?.percentile)).toEqual([0.375, 0.375, 0.375, 0.875]);
    expect(cells.map(({ price }) => price?.percentile)).toEqual([0.125, 0.625, 0.625, 0.625]);
  });

  it("puts the Cells in the middle when all of them have the same value", () => {
    expect(levelsOf(crossValues([5, 5], [900, 900]))).toEqual([[2, 2], [2, 2]]);
  });

  it("takes the thirds of the whole Layer, also of the Cells that lack the other datum", () => {
    const [a, b, c, d] = ["a", "b", "c", "d"];
    const cells = cross(
      [banded(a, { weightedSum: 10 }), banded(b, { weightedSum: 20 }), banded(c, { weightedSum: 30 }), withoutBand(d, "insufficient_data")],
      [withoutPrice(a), withoutPrice(b), priced(c, 900), priced(d, 1200)],
    );

    // Among the Cells with both data, `c` is alone and would be in the middle of each scale.
    expect(cells[2]).toMatchObject({ h3: c, status: "banded", incidents: { level: 3 }, price: { level: 1 } });
  });

  it("leaves out the Cells that lack a datum, and keeps the one they have", () => {
    const cells = cross(
      [banded("no-price"), withoutBand("no-incidents", "insufficient_data", 3, 1), withoutBand("neither", "insufficient_data")],
      [withoutPrice("no-price", 2), priced("no-incidents", 900), withoutPrice("neither")],
    );

    expect(cells).toEqual([
      { h3: "no-price", status: "insufficient_data", incidents: { percentile: 0.5, level: 2 }, price: null },
      { h3: "no-incidents", status: "insufficient_data", incidents: null, price: { percentile: 0.5, level: 2 } },
      { h3: "neither", status: "insufficient_data", incidents: null, price: null },
    ]);
  });

  it("gives nothing to a non-residential Cell", () => {
    expect(cross([withoutBand("a", "non_residential", 4, 2)], [withoutPrice("a", 7, "non_residential")])).toEqual([
      { h3: "a", status: "non_residential", incidents: null, price: null },
    ]);
  });

  it("lacks the price of a Cell that the housing cost Layer does not have", () => {
    expect(cross([banded("a")], [])).toMatchObject([{ status: "insufficient_data", price: null }]);
  });
});

describe("scoring a Cell", () => {
  /** The percentiles of the first Cell: 0.125 for the Incidents, the fewest, and 0.625 for the price. */
  const CELLS = crossValues([2, 9, 11, 30], [1000, 700, 800, 2000]);
  const scoresOf = (cells: HabitabilityCell[], priceWeight: number) => cells.map((cell) => habitabilityScore(cell, priceWeight));

  it("averages both data by halves, where fewer Incidents and a lower price add more", () => {
    // (87.5 + 37.5) / 2, (62.5 + 87.5) / 2, (37.5 + 62.5) / 2 and (12.5 + 12.5) / 2.
    expect(scoresOf(CELLS, 50)).toEqual([62.5, 75, 50, 12.5]);
  });

  it("follows only one of the data at each end", () => {
    expect(scoresOf(CELLS, 0)).toEqual([87.5, 62.5, 37.5, 12.5]);
    expect(scoresOf(CELLS, 100)).toEqual([37.5, 87.5, 62.5, 12.5]);
  });

  it("gives each datum its share in between", () => {
    // A fifth of 87.5 and four of 37.5.
    expect(habitabilityScore(CELLS[0]!, 80)).toBeCloseTo(47.5);
  });

  it("gives equal data one score", () => {
    // Percentiles: 0.375 and 0.875 for the Incidents, 0.25 and 0.75 for the price.
    expect(scoresOf(crossValues([5, 5, 5, 8], [900, 900, 700, 700]), 50)).toEqual([43.75, 43.75, 68.75, 43.75]);
  });

  it("gives 50 to all the Cells when they have the same data", () => {
    expect(scoresOf(crossValues([5, 5], [900, 900]), 30)).toEqual([50, 50]);
  });

  it("does not score a Cell that lacks a datum, not even when that one weighs nothing", () => {
    const cells = cross(
      [banded("no-price"), withoutBand("no-incidents", "insufficient_data"), withoutBand("neither", "insufficient_data"), withoutBand("island", "non_residential")],
      [withoutPrice("no-price"), priced("no-incidents", 900), withoutPrice("neither"), withoutPrice("island", 0, "non_residential")],
    );

    for (const priceWeight of [0, 50, 100]) expect(scoresOf(cells, priceWeight)).toEqual([null, null, null, null]);
  });
});
