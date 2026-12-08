import { z } from "zod";
import { CRIME_TYPE_CODES } from "./taxonomy.ts";

/** Format of the static Incidents file that the pipeline exports per urban area and the web reads. */
export const EXPORT_SCHEMA_VERSION = 2;

const longitude = z.number().min(-180).max(180);
const latitude = z.number().min(-90).max(90);

export const exportedIncidentSchema = z.object({
  id: z.string().min(1),
  crimeType: z.enum(CRIME_TYPE_CODES),
  occurredOn: z.iso.date(),
  coordinates: z.tuple([longitude, latitude]),
});

export const incidentExportSchema = z.object({
  version: z.literal(EXPORT_SCHEMA_VERSION),
  urbanArea: z.string().min(1),
  generatedAt: z.iso.datetime(),
  incidents: z.array(exportedIncidentSchema),
});

export type ExportedIncident = z.infer<typeof exportedIncidentSchema>;
export type IncidentExport = z.infer<typeof incidentExportSchema>;

/** Format of the static file, next to the Incidents one, with the urban area's name and the source of its polygon. */
export const URBAN_AREA_EXPORT_SCHEMA_VERSION = 1;

export const urbanAreaExportSchema = z.object({
  version: z.literal(URBAN_AREA_EXPORT_SCHEMA_VERSION),
  slug: z.string().min(1),
  name: z.string().min(1),
  generatedAt: z.iso.datetime(),
  /** Who to credit for the polygon (`name`), the attribution text its licence requires, and the data's version. */
  source: z.object({
    name: z.string().min(1),
    attribution: z.string().min(1),
    version: z.iso.date(),
  }),
});

export type UrbanAreaExport = z.infer<typeof urbanAreaExportSchema>;
