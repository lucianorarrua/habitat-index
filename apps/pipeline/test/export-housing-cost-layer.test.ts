import { spawnSync } from "node:child_process";
import { link, mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type HousingCostParameters, housingCostLayerExportSchema } from "@habitat/shared";
import { cellToLatLng, gridDisk, gridRing, latLngToCell } from "h3-js";
import { beforeEach, describe, expect, it } from "vitest";
import { CensusNotLoaded, housingCostReportText, InvalidLayerParameters, LayerAreaNotLoaded, UnusableListings } from "../src/layers/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { usePipeline } from "./harness.ts";
import { LIVED_IN_EVERYWHERE, livedInOnly } from "./scenario.ts";

const NOW = new Date("2026-12-27T15:00:00.000Z");

/** A Cell in downtown Santa Fe, whose surroundings are all inside the urban area, and one next to it. */
const DOWNTOWN = latLngToCell(-31.633, -60.7, 8);
const [NEIGHBOR] = gridRing(DOWNTOWN, 1) as [string];

let target: string;
let parameters: HousingCostParameters;
const pipeline = usePipeline({
  exportDirectory: () => target,
  now: () => NOW,
  urbanArea: {
    ...GRAN_SANTA_FE,
    // Read on every export, so each test sets its own.
    get housingCost() {
      return parameters;
    },
  },
});

beforeEach(async () => {
  target = await mkdtemp(join(tmpdir(), "habitat-housing-"));
  placed = 0;
  // Fixed here rather than read from the configuration, so that changing it breaks no worked example.
  parameters = {
    h3Resolution: 8,
    neighborRingWeights: [0.5],
    minDwellingsPerKm2: 10,
    minWeightedListings: 5,
    minUsdPerM2: 100,
    maxUsdPerM2: 6000,
    bandScale: { kind: "quantiles", count: 5 },
  };
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  await pipeline.loadCensus("gran-santa-fe", LIVED_IN_EVERYWHERE);
});

type Row = Record<string, unknown>;

let placed = 0;
/** A listing of 100 covered m² at this price per m², in a point of its own near the center of the Cell. All made up. */
function listing(cell: string, usdPerM2: number, over: Row = {}): Row {
  const [latitude, longitude] = cellToLatLng(cell);
  return { propertyType: "house", price: usdPerM2 * 100, currency: "USD", coveredM2: 100, location: [longitude + (placed++ % 40) * 0.00005, latitude], ...over };
}
const listings = (cell: string, prices: number[], over?: Row) => prices.map((usdPerM2) => listing(cell, usdPerM2, over));

const fileOf = (rows: unknown[], over: Row = {}) => ({ version: 1, source: "synthetic", readOn: "2026-12-26", listings: rows, ...over });

/** Writes a listings file, whole or as the text given, and runs the command's use case over it. */
async function exportFrom(content: unknown) {
  const file = join(await mkdtemp(join(tmpdir(), "habitat-listings-")), "listings.json");
  await writeFile(file, typeof content === "string" ? content : JSON.stringify(content));
  return pipeline.exportHousingCostLayer("gran-santa-fe", file);
}

const readLayer = async () => housingCostLayerExportSchema.parse(JSON.parse(await readFile(join(target, "gran-santa-fe", "housing-cost-layer.json"), "utf8")));

async function layerFrom(rows: Row[], over?: Row) {
  const { report } = await exportFrom(fileOf(rows, over));
  const layer = await readLayer();
  const cell = (h3: string, type: keyof typeof layer.byDwellingType = "all") => layer.byDwellingType[type].cells.find((c) => c.h3 === h3)!;
  return { layer, cell, report };
}

describe("export the housing cost Layer", () => {
  it("gives a Cell the median asking price per covered m² of its listings", async () => {
    const { cell } = await layerFrom(listings(DOWNTOWN, [900, 3000, 1000, 800, 1200]));

    expect(cell(DOWNTOWN)).toEqual({ h3: DOWNTOWN, status: "banded", band: 3, medianUsdPerM2: 1000, listingCount: 5 });
  });

  it("counts the listings of the neighbors with the weight of their ring", async () => {
    // 5 × 1000 whole and 6 × 2000 halved: the thousands hold 5 of the 8 that they weigh in all.
    const { cell } = await layerFrom([...listings(DOWNTOWN, [1000, 1000, 1000, 1000, 1000]), ...listings(NEIGHBOR, [2000, 2000, 2000, 2000, 2000, 2000])]);

    expect(cell(DOWNTOWN)).toMatchObject({ medianUsdPerM2: 1000, listingCount: 11 });
    // Here it is the other way: 2.5 against 6.
    expect(cell(NEIGHBOR)).toMatchObject({ medianUsdPerM2: 2000, listingCount: 11 });
  });

  it("takes the middle point, in whole USD, when half of the weight is on each side", async () => {
    const { cell } = await layerFrom(listings(DOWNTOWN, [800, 900, 1000, 1101, 1200, 1300]));

    // Between 1000 and 1101.
    expect(cell(DOWNTOWN).medianUsdPerM2).toBe(1051);
  });

  it("carries the day of the reading and its month, the source and the parameters, credits the census, and no listing", async () => {
    const { layer } = await layerFrom(listings(DOWNTOWN, [1000, 1000, 1000, 1000, 1000], { url: "https://example.com/1" }));

    expect(layer).toMatchObject({ version: 2, urbanArea: "gran-santa-fe", generatedAt: NOW.toISOString(), month: "2026-12", readOn: "2026-12-26", listingSource: "synthetic", parameters });
    expect(layer.sources).toEqual([{ id: "census", name: "Census", attribution: "Whoever made it", version: "1.3.1" }]);
    const text = await readFile(join(target, "gran-santa-fe", "housing-cost-layer.json"), "utf8");
    expect(text).not.toMatch(/example\.com|price"|coveredM2|location/);
  });

  it("does not touch the other files of the urban area", async () => {
    await pipeline.exportIncidentsAndLayer("gran-santa-fe");
    const others = () => Promise.all(["incidents.json", "security-layer.json"].map((name) => readFile(join(target, "gran-santa-fe", name), "utf8")));
    const before = await others();

    await layerFrom(listings(DOWNTOWN, [1000, 1000, 1000, 1000, 1000]));
    expect(await others()).toEqual(before);

    // Nor does an export of the Incidents take the prices away.
    await pipeline.exportIncidentsAndLayer("gran-santa-fe");
    expect((await readdir(join(target, "gran-santa-fe"))).sort()).toEqual(["housing-cost-layer.json", "incidents.json", "security-layer.json"]);
  });

  describe("each type of dwelling", () => {
    it("has its own medians, and a ph counts as an apartment", async () => {
      const { cell } = await layerFrom([
        ...listings(DOWNTOWN, [700, 700, 700, 700, 700]),
        ...listings(DOWNTOWN, [1500, 1500, 1500], { propertyType: "apartment" }),
        ...listings(DOWNTOWN, [1700, 1700, 1700], { propertyType: "ph" }),
      ]);

      expect(cell(DOWNTOWN, "house")).toMatchObject({ medianUsdPerM2: 700, listingCount: 5 });
      // Between 1500 and 1700.
      expect(cell(DOWNTOWN, "apartment")).toMatchObject({ medianUsdPerM2: 1600, listingCount: 6 });
      // The sixth of eleven.
      expect(cell(DOWNTOWN, "all")).toMatchObject({ medianUsdPerM2: 1500, listingCount: 11 });
    });

    it("may not reach the minimum where all of them together do", async () => {
      const { layer, cell } = await layerFrom([...listings(DOWNTOWN, [700, 700, 700, 700]), ...listings(DOWNTOWN, [1500, 1500], { propertyType: "apartment" })]);

      expect(cell(DOWNTOWN).status).toBe("banded");
      expect(cell(DOWNTOWN, "house")).toEqual({ h3: DOWNTOWN, status: "insufficient_data", band: null, medianUsdPerM2: null, listingCount: 4 });
      expect(layer.byDwellingType.apartment.zones).toEqual([]);
    });
  });

  describe("the minimum of listings", () => {
    it("counts each one with the weight of its ring: exactly the minimum is enough, and half a listing less is not", async () => {
      const { cell } = await layerFrom([...listings(DOWNTOWN, [1000, 1000, 1000, 1000]), ...listings(NEIGHBOR, [1000, 1000])]);

      // 4 + 2 × 0.5, and 2 + 4 × 0.5.
      expect(cell(DOWNTOWN)).toMatchObject({ status: "banded", listingCount: 6 });
      expect(cell(NEIGHBOR)).toEqual({ h3: NEIGHBOR, status: "insufficient_data", band: null, medianUsdPerM2: null, listingCount: 6 });
    });
  });

  it("gives a non-residential Cell no price, and its listings still count for its neighbors", async () => {
    await pipeline.loadCensus("gran-santa-fe", livedInOnly(NEIGHBOR));

    const { cell } = await layerFrom(listings(DOWNTOWN, Array.from({ length: 10 }, () => 1000)));

    expect(cell(DOWNTOWN)).toMatchObject({ status: "non_residential", band: null, medianUsdPerM2: null });
    expect(cell(NEIGHBOR)).toMatchObject({ status: "banded", medianUsdPerM2: 1000 });
  });

  describe("Bands", () => {
    /** Five Cells of the block, each with five listings of one price, with no neighbors that mix them. */
    async function bandsWith(prices: number[]) {
      parameters.neighborRingWeights = [];
      const block = gridDisk(DOWNTOWN, 1);
      const { layer, cell } = await layerFrom(prices.flatMap((usdPerM2, i) => listings(block[i]!, [usdPerM2, usdPerM2, usdPerM2, usdPerM2, usdPerM2])));
      return { layer, bands: prices.map((_, i) => cell(block[i]!).band) };
    }

    it("are quintiles of the price, 1 the highest and 5 the lowest", async () => {
      expect((await bandsWith([1500, 600, 2100, 900, 1200])).bands).toEqual([2, 5, 1, 4, 3]);
    });

    it("are shared by the Cells with the same price, and join the ones side by side in a Zone", async () => {
      const { layer, bands } = await bandsWith([900, 900, 900, 900, 2100]);

      expect(bands).toEqual([3, 3, 3, 3, 1]);
      expect(layer.byDwellingType.all.zones.map(({ band, cells }) => [band, cells.length]).sort()).toEqual([[1, 1], [3, 4]]);
    });
  });
});

describe("which listings count", () => {
  const five = () => listings(DOWNTOWN, [1000, 1000, 1000, 1000, 1000]);

  it.each<[string, Row, string]>([
    ["what is not a dwelling", { propertyType: "other" }, "notDwelling"],
    ["one in another currency, which is not converted", { currency: "ARS" }, "notInUsd"],
    ["one that does not tell its covered area", { coveredM2: null }, "withoutCoveredArea"],
    ["one under 100 USD per m²", { price: 9_999 }, "impossiblePrice"],
    ["one over 6.000 USD per m²", { price: 600_001 }, "impossiblePrice"],
    ["one in Paraná, across the river", { location: [-60.523, -31.732] }, "outsideArea"],
    ["one past the boundary, though its Cell touches the urban area", { location: cellToLatLng("88b24d3583fffff").reverse() }, "outsideArea"],
  ])("leaves out %s, and says so", async (_what, over, reason) => {
    const { cell, report } = await layerFrom([...five(), listing(DOWNTOWN, 1000, over)]);

    expect(cell(DOWNTOWN).listingCount).toBe(5);
    expect(report).toMatchObject({ read: 6, counted: { house: 5, apartment: 0 }, leftOut: { [reason]: 1 }, malformed: [] });
    expect(Object.values(report.leftOut).reduce((sum, count) => sum + count)).toBe(1);
  });

  it.each<[number, number]>([
    [111, 1],
    [1_111, 10],
    [111_111, 250],
    [1_111_111, 500],
    [123_456, 100],
    [1_234_567, 500],
    // Its price per m² is impossible too: what is told is that the price was made up.
    [111_111, 1],
  ])("leaves out a placeholder price, %d for %d m², and says so", async (price, coveredM2) => {
    const { cell, report } = await layerFrom([...five(), listing(DOWNTOWN, 1000, { price, coveredM2 })]);

    expect(cell(DOWNTOWN).listingCount).toBe(5);
    expect(report.leftOut).toMatchObject({ placeholderPrice: 1, impossiblePrice: 0 });
  });

  it.each<[number, number]>([
    [11, 0.1],
    [99_999, 100],
    [999_999, 200],
    [222_222, 200],
    [111_110, 100],
    [111_112, 100],
    [12_345, 100],
    [123_457, 100],
    [12_345_678, 5_000],
  ])("takes any other price, which may be real: %d for %d m²", async (price, coveredM2) => {
    const { cell, report } = await layerFrom([...five(), listing(DOWNTOWN, 1000, { price, coveredM2 })]);

    expect(cell(DOWNTOWN).listingCount).toBe(6);
    expect(Object.values(report.leftOut).every((count) => count === 0)).toBe(true);
  });

  it("lists every listing with a placeholder price: its price, covered area and type", async () => {
    const placeholders = [
      listing(DOWNTOWN, 1000, { price: 111_111, coveredM2: 250 }),
      listing(DOWNTOWN, 1000, { price: 1_234_567, coveredM2: 400.5, propertyType: "ph" }),
      ...Array.from({ length: 20 }, () => listing(DOWNTOWN, 1000, { price: 123_456, propertyType: "apartment" })),
    ];
    const { report } = await layerFrom([...five(), ...placeholders]);

    const text = housingCostReportText(report);
    expect(text).toMatch(/^Read 27 listings: 5 count, 5 houses and 0 apartments\.\nLeft out: 22 with a placeholder price\.\n/);
    expect(text).toContain("\nWith a placeholder price: 22\n  USD 111111, 250 m², house\n  USD 1234567, 400.5 m², ph\n  USD 123456, 100 m², apartment\n");
    expect(text.match(/^ {2}USD /gm)).toHaveLength(22);
  });

  it("takes the prices right at both limits", async () => {
    const { cell } = await layerFrom([...five(), listing(DOWNTOWN, 100), listing(DOWNTOWN, 6000)]);

    expect(cell(DOWNTOWN).listingCount).toBe(7);
  });

  it("counts once those with the same place, price and area, and apart those that differ in any", async () => {
    const [first, ...others] = five();
    const { cell, report } = await layerFrom([first!, ...others, first!, { ...first!, price: 100_500 }, { ...first!, coveredM2: 101 }]);

    expect(report.leftOut.repeated).toBe(1);
    expect(cell(DOWNTOWN).listingCount).toBe(7);
  });
});

describe("a malformed row", () => {
  it("is told with its number and what is wrong with it, and the others still count", async () => {
    const rows: Row[] = listings(DOWNTOWN, Array.from({ length: 20 }, () => 1000));
    rows.splice(2, 0, listing(DOWNTOWN, 1000, { price: "100.000" }));
    rows.push({ propertyType: "house" });

    const { cell, report } = await layerFrom(rows);

    expect(cell(DOWNTOWN).listingCount).toBe(20);
    expect(report.malformed.map(({ row }) => row)).toEqual([3, 22]);
    expect(report.malformed[0]!.reason).toMatch(/^price: /);
    expect(report.malformed[1]!.reason).toMatch(/price: .*currency: .*coveredM2: .*location: /);
    expect(housingCostReportText(report)).toMatch(/^Read 22 listings: 20 count, 20 houses and 0 apartments\.\nMalformed: 2\n {2}row 3: price: [^\n]+\n {2}row 22: /);
  });
});

describe("a reading with fewer listings than its source has", () => {
  /** The first of the rows is malformed: it was read too. */
  const read = (count: number, over: Row) => fileOf([{ propertyType: "house" }, ...listings(DOWNTOWN, Array.from({ length: count - 1 }, () => 1000))], over);

  it.each(["property_search", "synthetic"])("is taken with exactly 95 of every 100, the malformed ones included (%s)", async (source) => {
    const { report } = await exportFrom(read(95, { source, expectedCount: 100 }));

    expect(report).toMatchObject({ read: 95, malformed: [{ row: 1 }] });
    expect((await readLayer()).listingSource).toBe(source);
  });

  it.each(["property_search", "synthetic"])("is refused with 94 of every 100, saying both counts, and leaves the Layer exported before (%s)", async (source) => {
    await layerFrom(listings(DOWNTOWN, [2000, 2000, 2000, 2000, 2000]));
    const before = await readLayer();

    const failure = exportFrom(read(94, { source, expectedCount: 100 }));

    await expect(failure).rejects.toThrow(UnusableListings);
    await expect(failure).rejects.toThrow(/94 listings were read of the 100 expected/);
    expect(await readLayer()).toEqual(before);
  });

  it("is taken with more of them than expected", async () => {
    const { report } = await exportFrom(read(101, { source: "property_search", expectedCount: 100 }));

    expect(report.read).toBe(101);
  });
});

describe("a file that is of no use", () => {
  const five = () => listings(DOWNTOWN, [1000, 1000, 1000, 1000, 1000]);
  const whole = () => JSON.stringify(fileOf(five()));

  it.each<[string, () => unknown, RegExp]>([
    ["is empty", () => "", /not a whole JSON document/],
    ["was cut off", () => whole().slice(0, -40), /not a whole JSON document/],
    ["is something else", () => "<!doctype html>", /not a whole JSON document/],
    ["has no listings", () => fileOf([]), /There are no listings/],
    ["does not say its source", () => fileOf(five(), { source: undefined }), /source: /],
    ["names a source nobody knows", () => fileOf(five(), { source: "somewhere" }), /source: /],
    ["does not say when it was read", () => fileOf(five(), { readOn: undefined }), /readOn: /],
    ["was read from a search and does not say how many listings it has", () => fileOf(five(), { source: "property_search" }), /expectedCount: .*property_search/],
    ["expects a count that is not one", () => fileOf(five(), { expectedCount: "5" }), /expectedCount: /],
    ["expects no listings, and has some", () => fileOf(five(), { expectedCount: 0 }), /expectedCount: /],
    ["says it was read tomorrow", () => fileOf(five(), { readOn: "2026-12-28" }), /2026-12-28, which has not come yet/],
    ["is of another version", () => fileOf(five(), { version: 2 }), /version: /],
    ["changed the format of a type of listing", () => fileOf([...five(), listing(DOWNTOWN, 1000, { propertyType: "Casa" })]), /1 of the 6 listings are malformed[^]*row 6: propertyType/],
    ["leaves every Cell without a price", () => fileOf(five().slice(1)), /No Cell reaches the minimum of 5[^]*4 count, 4 houses/],
  ])("because it %s, fails saying so and leaves the Layer exported before", async (_why, content, message) => {
    await layerFrom(listings(DOWNTOWN, [2000, 2000, 2000, 2000, 2000]));
    const before = await readLayer();

    const failure = exportFrom(content());

    await expect(failure).rejects.toThrow(UnusableListings);
    await expect(failure).rejects.toThrow(message);
    expect(await readLayer()).toEqual(before);
  });

  it("writes nothing without the census, which tells where nobody lives", async () => {
    await pipeline.loadCensus("gran-santa-fe", { ...LIVED_IN_EVERYWHERE, tracts: [] });

    await expect(exportFrom(fileOf(five()))).rejects.toThrow(CensusNotLoaded);
    expect(await readdir(target)).toEqual([]);
  });
});

it("says how to load the urban area when it is not there", async () => {
  const file = join(target, "listings.json");
  await writeFile(file, JSON.stringify(fileOf(listings(DOWNTOWN, [1000, 1000, 1000, 1000, 1000]))));

  const failure = pipeline.exportHousingCostLayer("rosario", file);

  await expect(failure).rejects.toThrow(LayerAreaNotLoaded);
  await expect(failure).rejects.toThrow(/Load it with `pipeline seed`/);
});

describe("writing the file", () => {
  const five = () => fileOf(listings(DOWNTOWN, [1000, 1000, 1000, 1000, 1000]));
  const folder = () => join(target, "gran-santa-fe");

  it("puts the whole new file in place of the old one, which is never written over", async () => {
    await mkdir(folder());
    await writeFile(join(folder(), "housing-cost-layer.json"), "the old one");
    // A second name for the old file: writing over it would change what this one reads.
    await link(join(folder(), "housing-cost-layer.json"), join(target, "old.json"));

    await exportFrom(five());

    expect(await readFile(join(target, "old.json"), "utf8")).toBe("the old one");
    expect((await readLayer()).month).toBe("2026-12");
    expect(await readdir(folder())).toEqual(["housing-cost-layer.json"]);
  });

  it("leaves no temporary file behind when it fails", async () => {
    // A folder with that name cannot be replaced by a file.
    await mkdir(join(folder(), "housing-cost-layer.json"), { recursive: true });

    await expect(exportFrom(five())).rejects.toThrow();

    expect(await readdir(folder())).toEqual(["housing-cost-layer.json"]);
  });
});

it("reads the made-up listings of `fake-listings`, which are marked as such", async () => {
  const script = fileURLToPath(new URL("../scripts/generate-fake-listings.ts", import.meta.url));
  const { status } = spawnSync(process.execPath, [script, "fake.json"], { env: { ...process.env, INIT_CWD: target }, encoding: "utf8" });
  expect(status).toBe(0);

  const file = JSON.parse(await readFile(join(target, "fake.json"), "utf8"));
  expect(file).toMatchObject({ version: 1, source: "synthetic" });
  // Read on the day of the test's clock, which does not run.
  await exportFrom({ ...file, readOn: "2026-12-26" });
  expect((await readLayer()).listingSource).toBe("synthetic");
});

it("blames the configuration, and not the file, when the limits of the price are the wrong way round", async () => {
  parameters = { ...parameters, minUsdPerM2: 6000, maxUsdPerM2: 100 };

  await expect(exportFrom(fileOf(listings(DOWNTOWN, [2000, 2000, 2000, 2000, 2000])))).rejects.toThrow(InvalidLayerParameters);
});

describe("the command", () => {
  const run = (...args: string[]) => {
    const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
    return spawnSync(process.execPath, [main, "housing-cost", ...args], { env: { ...process.env, INIT_CWD: target, DATABASE_URL: "postgres://nobody@localhost:1/none" }, encoding: "utf8" });
  };

  it("fails with one line when the file is of no use, looking for it from where the operator is", async () => {
    await writeFile(join(target, "listings.json"), "{");

    const { stderr, status } = run("listings.json");

    expect(stderr).toBe(`The listings file ${join(target, "listings.json")} cannot be used: it is not a whole JSON document.\n`);
    expect(status).toBe(1);
  });

  it("says how it is used when no file is given", () => {
    const { stderr, status } = run();

    expect(stderr).toBe("Usage: housing-cost <listings.json>\n");
    expect(status).toBe(1);
  });
});
