import { z } from "zod";
import { EXPORT_WINDOW_MONTHS } from "./export-window.ts";

/** Format of the static file with an urban area's security Layer (Capa del Índice de seguridad), next to the Incidents one. */
export const SECURITY_LAYER_SCHEMA_VERSION = 1;

/** How many of a Cell's Incidents the Layer lists: those that contribute the most. */
export const TOP_INCIDENTS = 5;

/** The most Bands a scale can have: the web cannot tell the colours of more of them apart (DESIGN.md, "La escala de Franjas"). */
export const MAX_BANDS = 5;

const TOO_MANY_BANDS = `there cannot be more than ${MAX_BANDS} Bands, or their colours could not be told apart`;

/**
 * How weighted sums are split into Bands (Franjas): in as many quantiles as `count`, or at fixed `cuts` of the
 * weighted sum, in ascending order, which make one Band more than there are cuts. A sum equal to a cut falls in the
 * less safe of the two Bands. Either way there are `MAX_BANDS` at the most.
 */
export const bandScaleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("quantiles"), count: z.int().min(2).max(MAX_BANDS, TOO_MANY_BANDS) }),
  z.object({
    kind: z.literal("cuts"),
    cuts: z
      .array(z.number().positive())
      .min(1)
      .max(MAX_BANDS - 1, TOO_MANY_BANDS)
      .refine((cuts) => cuts.every((cut, i) => i === 0 || cut > cuts[i - 1]!), "the cuts must be in ascending order, with none repeated"),
  }),
]);

export type BandScale = z.infer<typeof bandScaleSchema>;

/** How many Bands a scale has. They go from 1, the least safe, to this number, the safest. */
export const bandCount = (scale: BandScale): number => (scale.kind === "quantiles" ? scale.count : scale.cuts.length + 1);

/** What an urban area configures of its security index. The export carries the values it was computed with. */
export const securityIndexParametersSchema = z.object({
  /** Size of the Cells, as an H3 resolution: 8 is about 0.7 km². */
  h3Resolution: z.int().min(0).max(15),
  /** What an Incident weighs in the Cells around its own, one weight per ring, the nearest first. In its own it weighs 1. */
  neighborRingWeights: z.array(z.number().positive().max(1)),
  /** The least weighted data (age weight × ring weight, without the severity) for a Cell to get a Band. */
  minWeightedData: z.number().positive(),
  /** Every how many months an Incident's weight halves. */
  halfLifeMonths: z.number().positive(),
  /**
   * After how many months an Incident no longer counts. Never more than the Incidents export covers, or a Cell
   * could owe its Band to Incidents nobody can open on the map.
   */
  cutoffMonths: z
    .int()
    .positive()
    .max(EXPORT_WINDOW_MONTHS, `the cutoff cannot be longer than the ${EXPORT_WINDOW_MONTHS} months that the Incidents export covers`),
  bandScale: bandScaleSchema,
  /**
   * With fewer dwellings than these per km², in its part inside the urban area, a Cell is non-residential (Celda no
   * residencial): no Band, whatever its data. With 0, none is.
   */
  minDwellingsPerKm2: z.number().nonnegative(),
});

export type SecurityIndexParameters = z.infer<typeof securityIndexParametersSchema>;

/**
 * The census that tells where hardly anybody lives. The Layer credits what the pipeline has loaded, which it marks with
 * this `id`; the name and the attribution are what is credited while that cannot be read.
 */
export const CENSUS_SOURCE = {
  id: "census",
  name: "INDEC, Censo 2022",
  attribution: "INDEC / Rodriguez & de Grande (CONICET) / Nissim Lebovits",
} as const;

/** Data the Layer is made with that must be credited: an `id` that never changes, its short name, the attribution its licence requires, and its version. */
export const layerSourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  attribution: z.string().min(1),
  version: z.string().min(1),
});

export type LayerSource = z.infer<typeof layerSourceSchema>;

/** What every Cell (Celda) carries, whatever its status. Its shape is not exported: it follows from its H3 index. */
const cellFields = {
  h3: z.string().regex(/^[0-9a-f]{15}$/),
  /** How many Incidents contribute, its own and its neighbors'. */
  incidentCount: z.int().nonnegative(),
  /** The Incidents that contribute the most, up to `TOP_INCIDENTS`, from most to least. Every one is in the Incidents export. */
  topIncidents: z.array(z.object({ id: z.string().min(1), contribution: z.number().positive() })).max(TOP_INCIDENTS),
};
const withoutBand = { band: z.null(), weightedSum: z.null() };

/** Only a `banded` Cell has a Band and a weighted sum (Suma ponderada), where higher is worse. */
export const securityCellSchema = z.discriminatedUnion("status", [
  z.object({ ...cellFields, status: z.literal("banded"), band: z.int().positive(), weightedSum: z.number().positive() }),
  z.object({ ...cellFields, status: z.literal("insufficient_data"), ...withoutBand }),
  z.object({ ...cellFields, status: z.literal("non_residential"), ...withoutBand }),
]);

export type SecurityCell = z.infer<typeof securityCellSchema>;
export type CellStatus = SecurityCell["status"];

/** A closed [longitude, latitude] ring, whose last point repeats the first, as in GeoJSON. */
const ringSchema = z
  .array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]))
  .min(4)
  .refine((ring) => ring[0]?.[0] === ring.at(-1)?.[0] && ring[0]?.[1] === ring.at(-1)?.[1], "an outline has to be closed");

/** Neighboring Cells of one Band (Zona), all those that can be reached from one another through shared sides. */
export const securityZoneSchema = z.object({
  band: z.int().positive(),
  /** The H3 indexes of its Cells. */
  cells: z.array(cellFields.h3).min(1),
  /** The rings of a GeoJSON Polygon: its outer edge first, and then one for each hole. */
  outline: z.array(ringSchema).min(1),
});

export type SecurityZone = z.infer<typeof securityZoneSchema>;

/** Whether every Cell with a Band is in exactly one Zone, of that same Band, and no other Cell is in any. */
function zonesCover(cells: SecurityCell[], zones: SecurityZone[]): boolean {
  const pending = new Map(cells.flatMap(({ h3, band }) => (band === null ? [] : [[h3, band] as const])));
  // Each Cell leaves on being found, so that a second Zone does not find it.
  return zones.every((zone) => zone.cells.every((h3) => pending.get(h3) === zone.band && pending.delete(h3))) && pending.size === 0;
}

export const securityLayerExportSchema = z
  .object({
    version: z.literal(SECURITY_LAYER_SCHEMA_VERSION),
    urbanArea: z.string().min(1),
    /** The same instant as the Incidents export it was computed from. */
    generatedAt: z.iso.datetime(),
    parameters: securityIndexParametersSchema,
    /** Sources to credit on the map, besides those of the Incidents and the polygon. */
    sources: z.array(layerSourceSchema),
    cells: z.array(securityCellSchema),
    zones: z.array(securityZoneSchema),
  })
  .refine(({ parameters, cells }) => cells.every(({ band }) => band === null || band <= bandCount(parameters.bandScale)), "a Cell's Band is not on the scale")
  .refine(({ cells, zones }) => zonesCover(cells, zones), "every Cell with a Band has to be in exactly one Zone, of its same Band, and no other Cell in any");

export type SecurityLayerExport = z.infer<typeof securityLayerExportSchema>;
