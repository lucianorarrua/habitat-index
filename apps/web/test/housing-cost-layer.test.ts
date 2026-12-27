import { afterEach, describe, expect, it, vi } from "vitest";
import { loadHousingCostLayer, listPrices, pricesOf } from "../src/housing-cost-layer.ts";
import { housingLayerOf, priced, withoutPrice } from "./housing-fixture.ts";

const [CENTRE, BESIDE, APART] = ["88b24d36e7fffff", "88b24d36e3fffff", "88b24d3447fffff"] as const;

describe("loading the prices", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const serving = (body: string, init: ResponseInit = {}) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, init)));

  it("reads the urban area's file, from under the path where the web is published", async () => {
    vi.stubEnv("BASE_URL", "/habitat-index/");
    const exported = housingLayerOf([priced(CENTRE, 1208), withoutPrice(APART, 0, "non_residential")]);
    serving(JSON.stringify(exported));

    await expect(loadHousingCostLayer("gran-santa-fe")).resolves.toEqual(exported);
    expect(fetch).toHaveBeenCalledWith("/habitat-index/data/gran-santa-fe/housing-cost-layer.json");
  });

  it.each<[string, string, ResponseInit]>([
    ["with a 404", "", { status: 404 }],
    ["with the web's own page, as Vite does", "<!doctype html>", { headers: { "content-type": "text/html" } }],
  ])("finds none, which is no failure, when the host answers %s", async (_, body, init) => {
    serving(body, init);

    await expect(loadHousingCostLayer("gran-santa-fe")).resolves.toBeNull();
  });

  it("fails, and does not take it for a missing file, when the host answers an error with a page", async () => {
    serving("<!doctype html>", { status: 503, headers: { "content-type": "text/html" } });

    await expect(loadHousingCostLayer("gran-santa-fe")).rejects.toThrow("No pudimos cargar los precios.");
  });

  const twice = housingLayerOf([priced(CENTRE, 1208)]);
  it.each<[string, unknown, number]>([
    ["cannot be served", {}, 500],
    ["does not match the schema", { ...housingLayerOf([]), version: 99 }, 200],
    ["does not say where the listings come from", { ...housingLayerOf([]), listingSource: undefined }, 200],
    ["leaves a Cell with a price out of every Zone", { ...twice, byDwellingType: { ...twice.byDwellingType, all: { cells: [priced(CENTRE, 1208)], zones: [] } } }, 200],
    ["does not have the same Cells for every type of dwelling", housingLayerOf([withoutPrice(CENTRE)], { house: [withoutPrice(BESIDE)] }), 200],
    ["names a Cell that does not exist", housingLayerOf([withoutPrice("fffffffffffffff")]), 200],
    ["has a Band out of the scale", housingLayerOf([priced(CENTRE, 1208, { band: 6 })]), 200],
  ])("fails with what the visitor reads when the file %s", async (_, body, status) => {
    serving(JSON.stringify(body), { status });

    await expect(loadHousingCostLayer("gran-santa-fe")).rejects.toThrow("No pudimos cargar los precios.");
  });
});

it("lists the Cells by Band, each from the highest price to the lowest, and counts the others", () => {
  const layer = housingLayerOf([priced("a", 900, { band: 5 }), priced("b", 1800), priced("c", 2400), withoutPrice("d", 2), withoutPrice("e", 0, "non_residential")]);
  const { bands, insufficient, nonResidential } = listPrices(pricesOf(layer, "all"));

  expect(bands.map(({ band, cells }) => [band, cells.map(({ h3 }) => h3)])).toEqual([[1, ["c", "b"]], [2, []], [3, []], [4, []], [5, ["a"]]]);
  expect([insufficient, nonResidential]).toEqual([1, 1]);
});
