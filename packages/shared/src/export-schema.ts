import { z } from "zod";
import type { LocationPrecision } from "./location-precision.ts";
import { CRIME_TYPE_CODES } from "./taxonomy.ts";
import { VEHICLES } from "./vehicle.ts";

/** Format of the static Incidents file that the pipeline exports per urban area and the web reads. */
export const EXPORT_SCHEMA_VERSION = 6;

/** What an exported file in the format of another version fails with, for all those that `export` writes. */
export const OUTDATED_EXPORT_MESSAGE = "it was exported in another format. Export it again with `pnpm -F @habitat/pipeline pipeline export`";

const longitude = z.number().min(-180).max(180);
const latitude = z.number().min(-90).max(90);
/** Whether a URL is a web link (http or https): never `javascript:`, `data:` or anything else a page could run. */
export function isWebUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/** A link the map opens: only the web's own protocols, never `javascript:` or `data:`. */
const webUrl = z.url({ protocol: /^https?$/ });

/** Level of detail of the exported point: only an address or an intersection gets a marker on the map. */
export const EXPORTED_PRECISIONS = ["address", "intersection", "street", "neighborhood"] as const satisfies readonly LocationPrecision[];

/** A Publication that supports the Incident: where it came out, never its headline, which may name people. */
export const exportedPublicationSchema = z.object({
  url: webUrl,
  source: z.string().min(1),
  publishedOn: z.iso.date(),
});

/** A confirmed Incident of the urban area, with its detail and the Publications that support it. */
export const exportedIncidentSchema = z.object({
  id: z.string().min(1),
  crimeType: z.enum(CRIME_TYPE_CODES),
  occurredOn: z.iso.date(),
  occurredOnApproximate: z.boolean(),
  title: z.string().min(1),
  locationText: z.string().nullable(),
  neighborhood: z.string().nullable(),
  /** The town as the Publications name it; null when none does, never assumed from the point. */
  locality: z.string().min(1).nullable(),
  /** What was stolen in a `robo_vehiculo`; null when no Publication says it, and in every other crime type. */
  vehicle: z.enum(VEHICLES).nullable(),
  /** The precision the geocoder reached. */
  geocodedPrecision: z.enum(EXPORTED_PRECISIONS),
  /** Whether the report its place comes from gives an address or an intersection, but only the street was found: its point is anywhere on the street. */
  isAnywhereOnStreet: z.boolean(),
  coordinates: z.tuple([longitude, latitude]),
  publications: z.array(exportedPublicationSchema).min(1),
});

export const incidentExportSchema = z.object({
  version: z.literal(EXPORT_SCHEMA_VERSION, OUTDATED_EXPORT_MESSAGE),
  urbanArea: z.string().min(1),
  /** When the file was written. It moves with every export, even when nothing new was searched for. */
  generatedAt: z.iso.datetime(),
  /** Up to which day every feed was searched for Publications: that of the feed scanned longest ago. Null while any has no scan that reached the end. */
  scannedOn: z.iso.date().nullable(),
  incidents: z.array(exportedIncidentSchema),
});

export type ExportedIncident = z.infer<typeof exportedIncidentSchema>;
export type ExportedPublication = z.infer<typeof exportedPublicationSchema>;
export type IncidentExport = z.infer<typeof incidentExportSchema>;

/** Format of the static file, next to the Incidents one, with the urban area's name and the source of its polygon. */
export const URBAN_AREA_EXPORT_SCHEMA_VERSION = 1;

export const urbanAreaExportSchema = z.object({
  version: z.literal(URBAN_AREA_EXPORT_SCHEMA_VERSION, OUTDATED_EXPORT_MESSAGE),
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
