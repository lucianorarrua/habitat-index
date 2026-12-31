import { type DwellingType, HOUSING_COST_LAYER_SCHEMA_VERSION, type HousingCostCell, type HousingCostLayerExport, type HousingCostMap } from "@habitat/shared";
import { OUTLINE } from "./layer-fixture.ts";

type PricedCell = Extract<HousingCostCell, { status: "banded" }>;

export const priced = (h3: string, medianUsdPerM2: number, over: Partial<PricedCell> = {}): HousingCostCell => ({
  h3, status: "banded", band: 1, medianUsdPerM2, listingCount: 12, ...over,
});

export const withoutPrice = (h3: string, listingCount = 0, status: "insufficient_data" | "non_residential" = "insufficient_data"): HousingCostCell => ({
  h3, status, band: null, medianUsdPerM2: null, listingCount,
});

const mapOf = (cells: HousingCostCell[]): HousingCostMap => ({
  cells,
  zones: cells.flatMap(({ h3, band }) => (band === null ? [] : [{ band, cells: [h3], outline: OUTLINE }])),
});

/** An exported Layer, all made up, with these Cells for all the dwellings; for each type, the same with no price unless given. */
export const housingLayerOf = (all: HousingCostCell[], byType: Partial<Record<Exclude<DwellingType, "all">, HousingCostCell[]>> = {}, changes: Partial<HousingCostLayerExport> = {}): HousingCostLayerExport => {
  const none = all.map(({ h3 }) => withoutPrice(h3));
  return {
    version: HOUSING_COST_LAYER_SCHEMA_VERSION,
    urbanArea: "gran-santa-fe",
    generatedAt: "2026-12-26T16:18:24.347Z",
    month: "2026-12",
    readOn: `${changes.month ?? "2026-12"}-26`,
    listingSource: "property_search",
    parameters: {
      h3Resolution: 8,
      neighborRingWeights: [0.5],
      minDwellingsPerKm2: 10,
      minWeightedListings: 5,
      minUsdPerM2: 100,
      maxUsdPerM2: 6000,
      bandScale: { kind: "quantiles", count: 5 },
    },
    sources: [],
    byDwellingType: { all: mapOf(all), house: mapOf(byType.house ?? none), apartment: mapOf(byType.apartment ?? none) },
    ...changes,
  };
};
