import { crossLayers, habitabilityScore, type HabitabilityCell, type HousingCostCell, type SecurityCell, topCells } from "@habitat/shared";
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

describe("ranking the Cells by their score", () => {
  /** A Cell with these percentiles. Its levels do not matter here. */
  const at = (h3: string, incidents: number, price: number): HabitabilityCell => ({
    h3,
    status: "banded",
    incidents: { percentile: incidents, level: 2 },
    price: { percentile: price, level: 2 },
  });
  const rankingOf = (cells: HabitabilityCell[], priceWeight: number, count = 10) => topCells(cells, priceWeight, count).map(({ cell }) => cell.h3);

  it("goes from the highest score to the lowest, and follows the weight", () => {
    const cells = crossValues([2, 9, 11, 30], [1000, 700, 800, 2000]);

    expect(topCells(cells, 50, 10).map(({ cell, score }) => [cell.h3, score])).toEqual([["cell-1", 75], ["cell-0", 62.5], ["cell-2", 50], ["cell-3", 12.5]]);
    expect(rankingOf(cells, 0)).toEqual(["cell-0", "cell-1", "cell-2", "cell-3"]);
    expect(rankingOf(cells, 100)).toEqual(["cell-1", "cell-2", "cell-0", "cell-3"]);
  });

  it("takes only as many as it is asked for", () => {
    const cells = idsOf(12).map((h3, i) => at(h3, i / 12, 0.5));

    expect(rankingOf(cells, 50)).toEqual(idsOf(10));
  });

  it("tells apart scores that read the same once rounded", () => {
    // 79.9 and 80.
    expect(rankingOf([at("a", 0.201, 0.5), at("b", 0.2, 0.5)], 0)).toEqual(["b", "a"]);
  });

  it("orders a tie by the index of the Cell, whatever the order they come in", () => {
    const [a, b, c] = [at("a", 0.1, 0.5), at("b", 0.5, 0.1), at("c", 0.3, 0.3)];

    expect(rankingOf([c, b, a], 50)).toEqual(["a", "b", "c"]);
    expect(rankingOf([b, a, c], 50)).toEqual(["a", "b", "c"]);
  });

  it("takes as a tie two scores that only the arithmetic of the computer tells apart", () => {
    const [b, a] = [at("b", 0.575, 0.575), at("a", 0.175, 0.975)];

    expect(habitabilityScore(b, 50)).not.toBe(habitabilityScore(a, 50));
    expect(rankingOf([b, a], 50)).toEqual(["a", "b"]);
  });

  it("leaves out the Cells that lack a datum, also when fewer than asked for are left", () => {
    const cells = cross(
      [banded("both"), banded("no-price"), withoutBand("no-incidents", "insufficient_data"), withoutBand("island", "non_residential")],
      [priced("both", 900), withoutPrice("no-price"), priced("no-incidents", 700), withoutPrice("island", 0, "non_residential")],
    );

    for (const priceWeight of [0, 50, 100]) expect(rankingOf(cells, priceWeight)).toEqual(["both"]);
    expect(rankingOf(cells.slice(1), 50)).toEqual([]);
  });
});
