import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { HousingCostParameters } from "@habitat/shared";
import { cellToLatLng, gridDisk, gridRing, latLngToCell } from "h3-js";
import { beforeEach, describe, expect, it } from "vitest";
import { UnusableListings } from "../src/layers/index.ts";
import { listingsMinimumText } from "../src/listings-minimum-text.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { usePipeline } from "./harness.ts";
import { LIVED_IN_EVERYWHERE, livedInOnly } from "./scenario.ts";

const SLUG = "gran-santa-fe";
const NOW = new Date("2026-12-27T15:00:00.000Z");

/** Nineteen Cells around downtown Santa Fe, all inside the urban area. */
const DOWNTOWN = latLngToCell(-31.633, -60.7, 8);
const BLOCK = gridDisk(DOWNTOWN, 2);
const [NEIGHBOR] = gridRing(DOWNTOWN, 1) as [string];

let target: string;
let parameters: HousingCostParameters;
const pipeline = usePipeline({
  exportDirectory: () => target,
  now: () => NOW,
  urbanArea: {
    ...GRAN_SANTA_FE,
    // Read on every run, so each test sets its own.
    get housingCost() {
      return parameters;
    },
  },
});

beforeEach(async () => {
  target = await mkdtemp(join(tmpdir(), "habitat-minimum-"));
  placed = 0;
  // With no rings each Cell has only its own listings, so what a draw of them gives can be worked out by hand.
  parameters = {
    h3Resolution: 8,
    neighborRingWeights: [],
    minDwellingsPerKm2: 10,
    minWeightedListings: 5,
    minUsdPerM2: 100,
    maxUsdPerM2: 6000,
    bandScale: { kind: "quantiles", count: 5 },
  };
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  await pipeline.loadCensus(SLUG, LIVED_IN_EVERYWHERE);
});

type Row = Record<string, unknown>;

let placed = 0;
/** Listings of 100 covered m² at these prices per m², each in a point of its own near the center of the Cell. All made up. */
const listings = (cell: string, prices: number[], over: Row = {}): Row[] =>
  prices.map((usdPerM2) => {
    const [latitude, longitude] = cellToLatLng(cell);
    return { propertyType: "house", price: usdPerM2 * 100, currency: "USD", coveredM2: 100, location: [longitude + (placed++ % 40) * 0.00005, latitude], ...over };
  });
const times = (count: number, usdPerM2: number): number[] => Array.from({ length: count }, () => usdPerM2);
const apartments = (cell: string, prices: number[]) => listings(cell, prices, { propertyType: "apartment" });

async function fileWith(rows: unknown[], over: Row = {}) {
  const file = join(await mkdtemp(join(tmpdir(), "habitat-listings-")), "listings.json");
  await writeFile(file, JSON.stringify({ version: 1, source: "synthetic", readOn: "2026-12-26", listings: rows, ...over }));
  return file;
}

async function analysisOf(rows: unknown[]) {
  const analysis = await pipeline.analyzeListingsMinimum(SLUG, await fileWith(rows));
  const at = (minimum: number) => analysis.minimums.find((m) => m.minimum === minimum)!;
  return { analysis, at };
}

/** `count` Cells whose listings all ask the same, so that no draw moves them. They have at least 8, enough for any minimum. */
const steady = (cells: string[], from = 1000) => cells.flatMap((cell, i) => listings(cell, times(8, from + i * 100)));

describe("which Cells are stable", () => {
  /** Five Cells, a Band for each. The middle one has these listings; the others, of 1000, 2000, 4000 and 5000, never move. */
  async function middleWith(prices: number[]) {
    const { at } = await analysisOf([1000, 2000, null, 4000, 5000].flatMap((price, i) => listings(BLOCK[i]!, price === null ? prices : times(8, price))));
    return at(3).byDwellingType.house;
  }

  it("is one that never leaves its Band", async () => {
    expect(await middleWith([3000, 3000, 3000])).toEqual({ priced: 5, stable: 5, percent: 100 });
  });

  it("is one that often moves to the next Band, on either side", async () => {
    // A quarter of the draws give 1500, and another quarter 3900: each is one Band away from that of 3000.
    expect(await middleWith([1500, 3000, 3900])).toMatchObject({ stable: 5 });
  });

  it("is not one that moves two Bands in a quarter of the draws", async () => {
    // Two or three of three draws are the 900 in 7 of 27 cases.
    expect(await middleWith([900, 3000, 3000])).toEqual({ priced: 5, stable: 4, percent: 80 });
  });

  it("is one that moves two Bands in fewer than 1 of every 10 draws", async () => {
    // Three or more of five draws are the 900 in 5.8 % of the cases.
    expect(await middleWith([900, 3000, 3000, 3000, 3000])).toMatchObject({ stable: 5 });
  });

  it("draws the listings of the neighbors too, each with the weight of its ring", async () => {
    parameters.neighborRingWeights = [0.5];
    await pipeline.loadCensus(SLUG, livedInOnly(DOWNTOWN));

    const { at } = await analysisOf([...listings(DOWNTOWN, times(16, 1000)), ...listings(NEIGHBOR, times(16, 2000))]);

    // The median leaves 1000 when at most 10 of the 32 drawn are its own: 2.5 % of the cases. If all weighed the same, 57 %.
    expect(at(3).byDwellingType.house).toEqual({ priced: 1, stable: 1, percent: 100 });
  });
});

describe("the recommended minimum", () => {
  /** A Cell with three listings that ask from the lowest to the highest: half of its draws go to one end of the scale. */
  const unsteady = (cell: string, make: typeof apartments = listings) => make(cell, [150, 1350, 5900]);

  it("is the lowest one with nine of every ten Cells stable, however many more Cells it has", async () => {
    const { analysis, at } = await analysisOf([...steady(BLOCK.slice(0, 9)), ...unsteady(BLOCK[9]!), ...apartments(BLOCK[10]!, times(8, 1400))]);

    expect(at(3)).toEqual({
      minimum: 3,
      byDwellingType: { all: { priced: 11, stable: 10, percent: 90.9 }, house: { priced: 10, stable: 9, percent: 90 }, apartment: { priced: 1, stable: 1, percent: 100 } },
      reached: true,
    });
    expect(analysis.recommended).toBe(3);
  });

  it("goes up when fewer than nine of every ten are, and the Cells that are left are", async () => {
    const { analysis, at } = await analysisOf([...steady(BLOCK.slice(0, 8)), ...unsteady(BLOCK[8]!), ...apartments(BLOCK[10]!, times(8, 1400))]);

    expect(at(3)).toMatchObject({ byDwellingType: { house: { priced: 9, stable: 8, percent: 88.8 } }, reached: false });
    expect(at(5)).toMatchObject({ byDwellingType: { house: { priced: 8, stable: 8 } }, reached: true });
    expect(analysis.minimums.map(({ minimum }) => minimum)).toEqual([3, 5, 8]);
    expect(analysis.recommended).toBe(5);
  });

  it("has to do for every type of dwelling at once", async () => {
    const { analysis, at } = await analysisOf([
      ...steady(BLOCK.slice(0, 12)),
      ...[1000, 1200, 1500, 1600].flatMap((price, i) => apartments(BLOCK[12 + i]!, times(8, price))),
      ...unsteady(BLOCK[16]!, apartments),
    ]);

    expect(at(3)).toMatchObject({ byDwellingType: { all: { percent: 94.1 }, house: { percent: 100 }, apartment: { priced: 5, stable: 4 } }, reached: false });
    expect(analysis.recommended).toBe(5);
  });

  it("is none when a type of dwelling has no Cell with a price, which proves nothing", async () => {
    const { analysis, at } = await analysisOf(steady(BLOCK.slice(0, 5)));

    expect(at(8).byDwellingType).toMatchObject({ house: { percent: 100 }, apartment: { priced: 0, stable: 0, percent: null } });
    expect(analysis.recommended).toBeNull();
  });
});

it("gives the same result every time for the same file", async () => {
  // Four or more of seven draws are the 150 in 10.8 % of the cases: whether each of these Cells is stable is up to the draw.
  const doubtful = (make: typeof apartments) => BLOCK.slice(8).flatMap((cell, i) => make(cell, [150, 150, ...times(5, 3000 + i * 100)]));
  const others = (make: typeof apartments) => BLOCK.slice(0, 8).flatMap((cell, i) => make(cell, times(8, 1000 + i * 100)));
  const file = await fileWith([...others(listings), ...doubtful(listings), ...others(apartments), ...doubtful(apartments)]);

  const first = await pipeline.analyzeListingsMinimum(SLUG, file);

  for (let run = 0; run < 3; run++) expect(await pipeline.analyzeListingsMinimum(SLUG, file)).toEqual(first);
});

it("counts the listings and the Cells as housing-cost does, and writes nothing", async () => {
  parameters.neighborRingWeights = [0.5];
  const rows = [...steady(BLOCK.slice(0, 11)), ...apartments(NEIGHBOR, times(6, 2000)), ...apartments(NEIGHBOR, times(2, 7000)), ...listings(NEIGHBOR, [1000], { price: 111_111 }), { propertyType: "house" }];
  const file = await fileWith([...rows, rows[0]]);

  const analysis = await pipeline.analyzeListingsMinimum(SLUG, file);
  expect(await readdir(target)).toEqual([]);
  expect(parameters.minWeightedListings).toBe(5);

  const { layer, report } = await pipeline.exportHousingCostLayer(SLUG, file);
  expect(report).toMatchObject({ leftOut: { placeholderPrice: 1, impossiblePrice: 2, repeated: 1 }, malformed: [{ row: 98 }] });
  expect(analysis.listings).toEqual(report);
  expect(listingsMinimumText(analysis)).toContain("\nWith a placeholder price: 1\n  USD 111111, 100 m², house\n");
  const { byDwellingType } = analysis.minimums.find(({ minimum }) => minimum === 5)!;
  for (const type of ["all", "house", "apartment"] as const) {
    expect(byDwellingType[type].priced).toBe(layer.byDwellingType[type].cells.filter(({ status }) => status === "banded").length);
  }
});

it("fails as housing-cost does with a file that is of no use", async () => {
  await expect(analysisOf([])).rejects.toThrow(UnusableListings);
  await expect(analysisOf(listings(DOWNTOWN, [1000, 1000]))).rejects.toThrow(/No Cell reaches the minimum of 3[^]*2 count, 2 houses/);
});

it("fails as housing-cost does with an incomplete reading", async () => {
  const cut = await fileWith(steady(BLOCK.slice(0, 5)), { source: "property_search", expectedCount: 100 });
  await expect(pipeline.analyzeListingsMinimum(SLUG, cut)).rejects.toThrow(/40 listings were read of the 100 expected/);

  const unknown = await fileWith(steady(BLOCK.slice(0, 5)), { source: "property_search" });
  await expect(pipeline.analyzeListingsMinimum(SLUG, unknown)).rejects.toThrow(/expectedCount: .*property_search/);
});

describe("the report", () => {
  it("says, for each minimum and type, the Cells with a price and the stable part, and which minimum to take", async () => {
    const { analysis } = await analysisOf([...steady(BLOCK.slice(0, 8)), ...listings(BLOCK[8]!, [150, 1350, 5900]), ...apartments(BLOCK[10]!, times(8, 1400))]);

    const text = listingsMinimumText(analysis);

    expect(text).toMatch(/^Read 75 listings: 75 count, 67 houses and 8 apartments\.\n/);
    expect(text).toContain("Minimum 3: not enough\n  all        10 Cells with a price, 9 stable (90%)\n  house      9 Cells with a price, 8 stable (88.8%)\n  apartment  1 Cells with a price, 1 stable (100%)\n");
    expect(text).toContain("Minimum 5 (configured today): enough\n");
    expect(text).toContain("Recommended minimum: 5.");
    expect(text).toContain("made up");
  });

  it("says that none is enough, and that the Layer is not to be published", async () => {
    const { analysis } = await analysisOf(steady(BLOCK.slice(0, 5)));

    expect(listingsMinimumText(analysis)).toMatch(/apartment {2}no Cell with a price\n[^]*No minimum is enough: the Layer is not to be published/);
  });
});

describe("the command", () => {
  it.each([[[]], [["a.json", "b.json"]]])("says how it is used when it is given %j", (args) => {
    const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
    const env = { ...process.env, DATABASE_URL: "postgres://nobody@localhost:1/none" };

    const { stderr, status } = spawnSync(process.execPath, [main, "analyze-housing-cost", ...args], { env, encoding: "utf8" });

    expect(stderr).toBe("Usage: analyze-housing-cost <listings.json>\n");
    expect(status).toBe(1);
  });
});
