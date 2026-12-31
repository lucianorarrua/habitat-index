import {
  dayOf,
  type DwellingType,
  HOUSING_COST_LAYER_SCHEMA_VERSION,
  type HousingCostLayerExport,
  housingCostLayerExportSchema,
  type HousingCostMap,
  type HousingCostParameters,
  housingCostParametersSchema,
  type LayerSource,
} from "@habitat/shared";
import { type AreaPolygon, cellAt, isInside, type LayerGrid } from "../domain/grid.ts";
import { computeHousingCost, type PricedListing } from "../domain/housing-cost.ts";
import { isPlaceholderPrice, type Listing, type ListingReading, type PropertyType, UnusableListings } from "../domain/listings.ts";
import type { LayerAreaRepository, LayerExportTarget, ListingReader } from "../domain/ports.ts";
import { zonesOf } from "../domain/zones.ts";
import { type HousingCostReport, housingCostReportText, malformedText, type PlaceholderListing } from "./housing-cost-report.ts";
import { checkedParameters, InvalidLayerExport, loadLayerGrid } from "./layer-grid.ts";

/** With a larger part of its rows malformed, the format of a reading has changed: what is left of it would pass for the whole. */
const MAX_MALFORMED_SHARE = 0.1;

/** With a smaller part of the listings its source has, a reading was cut short. The margin is for those taken down while it was being read. */
const MIN_READ_SHARE = 0.95;

/** What each property counts as; `null` for what is not a dwelling. */
const DWELLING_OF: Record<PropertyType, Exclude<DwellingType, "all"> | null> = { house: "house", apartment: "apartment", ph: "apartment", other: null };

type Counted = PricedListing & { type: Exclude<DwellingType, "all"> };

/** The listings that count, by the rules of ADR 0007, and why the others do not. */
function countListings(listings: Listing[], grid: LayerGrid, polygon: AreaPolygon, { h3Resolution, minUsdPerM2, maxUsdPerM2 }: HousingCostParameters) {
  const leftOut: HousingCostReport["leftOut"] = { notDwelling: 0, notInUsd: 0, withoutCoveredArea: 0, placeholderPrice: 0, impossiblePrice: 0, outsideArea: 0, repeated: 0 };
  const placeholders: PlaceholderListing[] = [];
  const seen = new Set<string>();
  const judge = ({ propertyType, price, currency, coveredM2, location }: Listing): Counted | keyof typeof leftOut => {
    const type = DWELLING_OF[propertyType];
    if (!type) return "notDwelling";
    if (currency !== "USD") return "notInUsd";
    if (coveredM2 === null) return "withoutCoveredArea";
    // Before the limits, which would tell some of them as a wrong price per m².
    if (isPlaceholderPrice(price)) {
      placeholders.push({ price, coveredM2, propertyType });
      return "placeholderPrice";
    }
    const usdPerM2 = price / coveredM2;
    if (usdPerM2 < minUsdPerM2 || usdPerM2 > maxUsdPerM2) return "impossiblePrice";
    const cell = cellAt(location, h3Resolution);
    if (!grid.cells.has(cell) || !isInside(polygon, location)) return "outsideArea";
    // Five decimals are about a meter: the same place, however its source rounds it.
    const key = [location.longitude.toFixed(5), location.latitude.toFixed(5), price, coveredM2].join(" ");
    if (seen.has(key)) return "repeated";
    seen.add(key);
    return { type, cell, usdPerM2 };
  };

  const counted: Counted[] = [];
  for (const listing of listings) {
    const result = judge(listing);
    if (typeof result === "string") leftOut[result] += 1;
    else counted.push(result);
  }
  return { counted, leftOut, placeholders };
}

/** Fails when what a reading says of itself, or how it is written, makes it useless. */
function checkReading({ readOn, expectedCount, listings, malformed }: ListingReading, today: string) {
  if (readOn > today) throw new UnusableListings(`The listings say they were read on ${readOn}, which has not come yet.`);
  const rows = listings.length + malformed.length;
  if (rows === 0) throw new UnusableListings("There are no listings.");
  if (expectedCount !== undefined && rows < expectedCount * MIN_READ_SHARE) {
    throw new UnusableListings(`The reading is incomplete: ${rows} listings were read of the ${expectedCount} expected, less than ${MIN_READ_SHARE * 100} %.`);
  }
  if (malformed.length > rows * MAX_MALFORMED_SHARE) {
    throw new UnusableListings(`${malformed.length} of the ${rows} listings are malformed, too many to trust the others.\n${malformedText(malformed)}`);
  }
}

/** All that an urban area's housing cost index is computed from, for a reading of listings. */
export type HousingCostInputs = {
  parameters: HousingCostParameters;
  reading: ListingReading;
  /** The Cells it is computed over, and which of them are non-residential. */
  grid: LayerGrid;
  /** The census that tells which those are, to credit it. */
  census: LayerSource;
  /** The listings that count for each type of dwelling. */
  listings: Record<DwellingType, PricedListing[]>;
  report: HousingCostReport;
};

/**
 * Gathers what the housing cost index is computed from. The exported Layer and the analysis of its minimum both start
 * here, so that the analysis always counts the listings that the Layer does. It fails when the configuration is not
 * valid, when the reading is of no use (`UnusableListings`), or when the urban area or its census is not loaded.
 */
export const housingCostInputs =
  (areas: LayerAreaRepository, configured: HousingCostParameters, now: () => Date = () => new Date()) =>
  async (urbanArea: string, reader: ListingReader): Promise<HousingCostInputs> => {
    const parameters = checkedParameters(housingCostParametersSchema, configured, `The housing cost index of ${urbanArea}`);
    const today = dayOf(now().toISOString());
    const reading = await reader.read();
    checkReading(reading, today);
    const { grid, census, polygon } = await loadLayerGrid(areas)(urbanArea, parameters);
    const { counted, leftOut, placeholders } = countListings(reading.listings, grid, polygon, parameters);
    const only = (wanted: Counted["type"]) => counted.filter(({ type }) => type === wanted);
    const listings = { all: counted, house: only("house"), apartment: only("apartment") };
    const report: HousingCostReport = {
      read: reading.listings.length + reading.malformed.length,
      counted: { house: listings.house.length, apartment: listings.apartment.length },
      leftOut,
      placeholders,
      malformed: reading.malformed,
    };
    return { parameters, reading, grid, census, listings, report };
  };

/**
 * Computes an urban area's housing cost Layer (Capa) from the listings of a day and writes it to its static file, with
 * no listing in it. It fails without touching the target when the reading is of no use (`UnusableListings`), when it
 * leaves every Cell without a price, or when the urban area or its census is not loaded.
 */
export const exportHousingCostLayer =
  (areas: LayerAreaRepository, target: LayerExportTarget, configured: HousingCostParameters, now: () => Date = () => new Date()) =>
  async (urbanArea: string, reader: ListingReader): Promise<{ layer: HousingCostLayerExport; report: HousingCostReport }> => {
    const generatedAt = now().toISOString();
    const { parameters, reading, grid, census, listings, report } = await housingCostInputs(areas, configured, now)(urbanArea, reader);

    const mapOf = (type: DwellingType): HousingCostMap => {
      const cells = computeHousingCost(grid, listings[type], parameters);
      return { cells, zones: zonesOf(cells) };
    };
    const all = mapOf("all");
    if (all.zones.length === 0) {
      throw new UnusableListings(`No Cell reaches the minimum of ${parameters.minWeightedListings} listings to have a price.\n${housingCostReportText(report)}`);
    }

    const result = housingCostLayerExportSchema.safeParse({
      version: HOUSING_COST_LAYER_SCHEMA_VERSION,
      urbanArea,
      generatedAt,
      month: reading.readOn.slice(0, 7),
      readOn: reading.readOn,
      listingSource: reading.source,
      parameters,
      sources: [census],
      byDwellingType: { all, house: mapOf("house"), apartment: mapOf("apartment") },
    } satisfies HousingCostLayerExport);
    if (!result.success) throw new InvalidLayerExport(`The housing cost Layer of ${urbanArea} does not match the schema: ${result.error.message}`);
    await target.writeHousingCostLayer(urbanArea, result.data);

    return { layer: result.data, report };
  };
