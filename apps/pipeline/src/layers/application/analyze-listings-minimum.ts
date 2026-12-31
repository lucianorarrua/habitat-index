import { DWELLING_TYPES, type DwellingType, type HousingCostParameters, type ListingSource } from "@habitat/shared";
import { UnusableListings } from "../domain/listings.ts";
import type { LayerAreaRepository, ListingReader } from "../domain/ports.ts";
import { DRAWS, measureStability, type PriceStability } from "../domain/price-stability.ts";
import { housingCostInputs } from "./export-housing-cost-layer.ts";
import { type HousingCostReport, housingCostReportText } from "./housing-cost-report.ts";

/** The minimums to choose from, the lowest first, and the part of the Cells that has to be stable: ADR 0007 set both before seeing the data. */
const MINIMUMS = [3, 5, 8] as const;
const MIN_STABLE_PERCENT = 90;

/** The Cells with a price, and which part of them is stable. */
export type StableCells = {
  priced: number;
  stable: number;
  /** To one decimal, always downwards, so that it never reads as enough when it is not; null when no Cell has a price. */
  percent: number | null;
};

/** One of the minimums, measured. */
export type MeasuredMinimum = {
  minimum: number;
  byDwellingType: Record<DwellingType, StableCells>;
  /** Whether enough Cells are stable for every type of dwelling at once. */
  reached: boolean;
};

export type ListingsMinimumAnalysis = {
  urbanArea: string;
  /** The day the listings were read. */
  readOn: string;
  listingSource: ListingSource;
  /** What was done with each listing, as `housing-cost` tells it. */
  listings: HousingCostReport;
  /** Those configured today. Only their minimum is not used. */
  parameters: HousingCostParameters;
  /** How many times the listings of each Cell were drawn. */
  draws: number;
  minStablePercent: number;
  minimums: MeasuredMinimum[];
  /** The lowest minimum that is enough; null when none is, and then the Layer is not to be published. */
  recommended: number | null;
};

/** In whole numbers, so that no rounding moves it across the limit. With no Cell there is nothing that proves it. */
const isEnough = ({ priced, stable }: StableCells): boolean => priced > 0 && stable * 100 >= priced * MIN_STABLE_PERCENT;

/**
 * Measures which minimum of listings gives prices that do not depend on which ones happened to be there, with the
 * criterion of ADR 0007. It counts the listings and computes the index as the exported Layer does, and writes nothing.
 * It fails when the exported Layer would, or when no Cell reaches the lowest of the minimums.
 */
export const analyzeListingsMinimum =
  (areas: LayerAreaRepository, configured: HousingCostParameters, now?: () => Date) =>
  async (urbanArea: string, reader: ListingReader): Promise<ListingsMinimumAnalysis> => {
    const { parameters, reading, grid, listings, report } = await housingCostInputs(areas, configured, now)(urbanArea, reader);

    const measured = Object.fromEntries(DWELLING_TYPES.map((type) => [type, measureStability(grid, listings[type], parameters, MINIMUMS)])) as Record<DwellingType, PriceStability[]>;
    if (measured.all[0]!.priced === 0) {
      throw new UnusableListings(`No Cell reaches the minimum of ${MINIMUMS[0]} listings to have a price.\n${housingCostReportText(report)}`);
    }

    const minimums = MINIMUMS.map((minimum, i): MeasuredMinimum => {
      const cellsOf = (type: DwellingType): StableCells => {
        const { priced, stable } = measured[type][i]!;
        return { priced, stable, percent: priced === 0 ? null : Math.floor((stable * 1000) / priced) / 10 };
      };
      const byDwellingType = { all: cellsOf("all"), house: cellsOf("house"), apartment: cellsOf("apartment") };
      return { minimum, byDwellingType, reached: DWELLING_TYPES.every((type) => isEnough(byDwellingType[type])) };
    });

    return {
      urbanArea,
      readOn: reading.readOn,
      listingSource: reading.source,
      listings: report,
      parameters,
      draws: DRAWS,
      minStablePercent: MIN_STABLE_PERCENT,
      minimums,
      recommended: minimums.find(({ reached }) => reached)?.minimum ?? null,
    };
  };
