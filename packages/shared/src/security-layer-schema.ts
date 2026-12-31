import { z } from "zod";
import { OUTDATED_EXPORT_MESSAGE } from "./export-schema.ts";
import { EXPORT_WINDOW_MONTHS } from "./export-window.ts";
import { bandCount, bandScaleSchema, cellIndexSchema, layerGridParameters, layerSourceSchema, layerZoneSchema, zonesCover } from "./layer-schema.ts";

/** Format of the static file with an urban area's security Layer (Capa del Índice de seguridad), next to the Incidents one. */
export const SECURITY_LAYER_SCHEMA_VERSION = 3;

/** How many of a Cell's Incidents the Layer lists: those that contribute the most. */
export const TOP_INCIDENTS = 5;

/** What an urban area configures of its security index. The export carries the values it was computed with. */
export const securityIndexParametersSchema = z.object({
  ...layerGridParameters,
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
   * An Incident known only by its neighborhood counts in equal parts in the Cells with their center less than these
   * meters from the neighborhood's point. With 0, it does not count.
   */
  neighborhoodRadiusMeters: z.number().nonnegative(),
});

export type SecurityIndexParameters = z.infer<typeof securityIndexParametersSchema>;

/** What every Cell (Celda) carries, whatever its status. */
const cellFields = {
  h3: cellIndexSchema,
  /** How many Incidents contribute, its own and its neighbors'. */
  incidentCount: z.int().nonnegative(),
  /** How many of those are in the Cell itself, not in a neighbor. */
  ownIncidentCount: z.int().nonnegative(),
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

export const securityLayerExportSchema = z
  .object({
    version: z.literal(SECURITY_LAYER_SCHEMA_VERSION, OUTDATED_EXPORT_MESSAGE),
    urbanArea: z.string().min(1),
    /** The same instant as the Incidents export it was computed from. */
    generatedAt: z.iso.datetime(),
    parameters: securityIndexParametersSchema,
    /** Sources to credit on the map, besides those of the Incidents and the polygon. */
    sources: z.array(layerSourceSchema),
    cells: z.array(securityCellSchema),
    zones: z.array(layerZoneSchema),
  })
  .refine(({ parameters, cells }) => cells.every(({ band }) => band === null || band <= bandCount(parameters.bandScale)), "a Cell's Band is not on the scale")
  .refine(({ cells }) => cells.every(({ ownIncidentCount, incidentCount }) => ownIncidentCount <= incidentCount), "a Cell has more Incidents of its own than Incidents that contribute")
  .refine(({ cells, zones }) => zonesCover(cells, zones), "every Cell with a Band has to be in exactly one Zone, of its same Band, and no other Cell in any");

export type SecurityLayerExport = z.infer<typeof securityLayerExportSchema>;
