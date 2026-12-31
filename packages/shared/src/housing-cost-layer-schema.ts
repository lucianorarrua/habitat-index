import { z } from "zod";
import { bandCount, bandScaleSchema, cellIndexSchema, layerGridParameters, layerSourceSchema, layerZoneSchema, zonesCover } from "./layer-schema.ts";

/**
 * Format of the static file with an urban area's housing cost Layer (Capa del Índice de costo de vivienda), next to the
 * Incidents one. It carries no listing (Aviso): only, for each Cell, the median and how many listings are behind it.
 */
export const HOUSING_COST_LAYER_SCHEMA_VERSION = 2;
const OUTDATED_PRICES_MESSAGE = "it was exported in another format. Export it again with `pnpm -F @habitat/pipeline pipeline housing-cost <file>`";

/**
 * Where the listings come from. `synthetic` ones are made up, to develop with: the web says so and a Layer made with
 * them is never published.
 */
export const LISTING_SOURCES = ["property_search", "synthetic"] as const;
export type ListingSource = (typeof LISTING_SOURCES)[number];

/** Which dwellings the index is computed over: all of them, only houses, or only apartments. */
export const DWELLING_TYPES = ["all", "house", "apartment"] as const;
export type DwellingType = (typeof DWELLING_TYPES)[number];

/** What an urban area configures of its housing cost index. The export carries the values it was computed with. */
export const housingCostParametersSchema = z
  .object({
    ...layerGridParameters,
    /** The least listings, each with the weight of its ring, for a Cell to get a price and a Band. */
    minWeightedListings: z.number().positive(),
    /** A listing under or over these prices per m² does not count: it is a mistake, not a price. */
    minUsdPerM2: z.number().positive(),
    maxUsdPerM2: z.number().positive(),
    bandScale: bandScaleSchema,
  })
  .refine(({ minUsdPerM2, maxUsdPerM2 }) => minUsdPerM2 < maxUsdPerM2, "the lowest price has to be under the highest");

export type HousingCostParameters = z.infer<typeof housingCostParametersSchema>;

const cellFields = {
  h3: cellIndexSchema,
  /** How many listings count in it, its own and its neighbors'. */
  listingCount: z.int().nonnegative(),
};
const withoutBand = { band: z.null(), medianUsdPerM2: z.null() };

/** Only a `banded` Cell has a price: the median asking price of the listings that count in it, in whole USD per covered m². */
export const housingCostCellSchema = z.discriminatedUnion("status", [
  z.object({ ...cellFields, status: z.literal("banded"), band: z.int().positive(), medianUsdPerM2: z.int().positive() }),
  z.object({ ...cellFields, status: z.literal("insufficient_data"), ...withoutBand }),
  z.object({ ...cellFields, status: z.literal("non_residential"), ...withoutBand }),
]);

export type HousingCostCell = z.infer<typeof housingCostCellSchema>;

const housingCostMapSchema = z
  .object({ cells: z.array(housingCostCellSchema), zones: z.array(layerZoneSchema) })
  .refine(({ cells, zones }) => zonesCover(cells, zones), "every Cell with a Band has to be in exactly one Zone, of its same Band, and no other Cell in any");

/** The index computed over one of the `DWELLING_TYPES`, with its own scale of Bands. */
export type HousingCostMap = z.infer<typeof housingCostMapSchema>;

export const housingCostLayerExportSchema = z
  .object({
    version: z.literal(HOUSING_COST_LAYER_SCHEMA_VERSION, OUTDATED_PRICES_MESSAGE),
    urbanArea: z.string().min(1),
    generatedAt: z.iso.datetime(),
    /** The month the listings were active in, as "2026-12". */
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    /** The day the listings were read, in that month. */
    readOn: z.iso.date(),
    listingSource: z.enum(LISTING_SOURCES),
    parameters: housingCostParametersSchema,
    /** Sources to credit on the map, besides that of the listings and that of the polygon. */
    sources: z.array(layerSourceSchema),
    byDwellingType: z.object({ all: housingCostMapSchema, house: housingCostMapSchema, apartment: housingCostMapSchema }),
  })
  .refine(({ month, readOn }) => readOn.startsWith(month), "the day of the reading is not in its month")
  .refine(
    ({ parameters, byDwellingType }) => DWELLING_TYPES.every((type) => byDwellingType[type].cells.every(({ band }) => band === null || band <= bandCount(parameters.bandScale))),
    "a Cell's Band is not on the scale",
  )
  .refine(
    ({ byDwellingType: { all, house, apartment } }) =>
      [house, apartment].every(({ cells }) => cells.length === all.cells.length && cells.every(({ h3 }, i) => h3 === all.cells[i]!.h3)),
    "every type of dwelling has to have the same Cells, in the same order",
  );

export type HousingCostLayerExport = z.infer<typeof housingCostLayerExportSchema>;
