import { z } from "zod";

/** The most Bands a scale can have: the web cannot tell the colours of more of them apart (DESIGN.md, "La escala de Franjas"). */
export const MAX_BANDS = 5;

const TOO_MANY_BANDS = `there cannot be more than ${MAX_BANDS} Bands, or their colours could not be told apart`;

/**
 * How the values of a Layer are split into Bands (Franjas): in as many quantiles as `count`; in the `shares` of its Cells,
 * in whole percentages, that each Band takes, from band 1 on; or at fixed `cuts` of the value, in ascending order, which
 * make one Band more than there are cuts. A value equal to a cut falls in the lower of the two Bands. Whatever the kind,
 * there are `MAX_BANDS` at the most.
 */
export const bandScaleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("quantiles"), count: z.int().min(2).max(MAX_BANDS, TOO_MANY_BANDS) }),
  z.object({
    kind: z.literal("shares"),
    shares: z
      .array(z.int().positive())
      .min(2)
      .max(MAX_BANDS, TOO_MANY_BANDS)
      .refine((shares) => shares.reduce((sum, share) => sum + share, 0) === 100, "the shares must add up to 100"),
  }),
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

/** How many Bands a scale has. They go from 1, that of the highest values, to this number, that of the lowest. */
export function bandCount(scale: BandScale): number {
  if (scale.kind === "quantiles") return scale.count;
  return scale.kind === "shares" ? scale.shares.length : scale.cuts.length + 1;
}

/** The H3 index of a Cell (Celda). Its shape is not exported: it follows from it. */
export const cellIndexSchema = z.string().regex(/^[0-9a-f]{15}$/);

/** What an urban area configures of the Cells of any Layer, and of how the data around each one counts in it. */
export const layerGridParameters = {
  /** Size of the Cells, as an H3 resolution: 9 is about 0.1 km². */
  h3Resolution: z.int().min(0).max(15),
  /** What a data point weighs in the Cells around its own, one weight per ring, the nearest first. In its own it weighs 1. */
  neighborRingWeights: z.array(z.number().positive().max(1)),
  /**
   * With fewer dwellings than these per km², in its part inside the urban area, a Cell is non-residential (Celda no
   * residencial): no Band, whatever its data. With 0, none is.
   */
  minDwellingsPerKm2: z.number().nonnegative(),
};

/** What tells the Band of a Cell, in any Layer. */
type BandedOrNot = { h3: string; band: number | null };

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

/** A closed [longitude, latitude] ring, whose last point repeats the first, as in GeoJSON. */
const ringSchema = z
  .array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]))
  .min(4)
  .refine((ring) => ring[0]?.[0] === ring.at(-1)?.[0] && ring[0]?.[1] === ring.at(-1)?.[1], "an outline has to be closed");

/** Neighboring Cells of one Band (Zona), all those that can be reached from one another through shared sides. */
export const layerZoneSchema = z.object({
  band: z.int().positive(),
  /** The H3 indexes of its Cells. */
  cells: z.array(cellIndexSchema).min(1),
  /** The rings of a GeoJSON Polygon: its outer edge first, and then one for each hole. */
  outline: z.array(ringSchema).min(1),
});

export type LayerZone = z.infer<typeof layerZoneSchema>;

/** Whether every Cell with a Band is in exactly one Zone, of that same Band, and no other Cell is in any. */
export function zonesCover(cells: BandedOrNot[], zones: LayerZone[]): boolean {
  const pending = new Map(cells.flatMap(({ h3, band }) => (band === null ? [] : [[h3, band] as const])));
  // Each Cell leaves on being found, so that a second Zone does not find it.
  return zones.every((zone) => zone.cells.every((h3) => pending.get(h3) === zone.band && pending.delete(h3))) && pending.size === 0;
}
