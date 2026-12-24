import { CRIME_TYPES, EXPORT_SCHEMA_VERSION, EXPORT_WINDOW_MONTHS, type IncidentExport, incidentExportSchema, isWebUrl, isWithinMonths } from "@habitat/shared";
import type { ExportableIncident } from "../domain/incident.ts";
import type { ExportTarget, IncidentRepository } from "../domain/ports.ts";

export const listExtractedIncidents = (repo: IncidentRepository) => () => repo.extracted();

export class InvalidExport extends Error {}

/** Exporting an urban area that is not loaded is an error, not an empty file. */
export class UrbanAreaNotLoaded extends Error {}

/**
 * The Incidents with only the Publications whose link the map may open (http or https): one bad link
 * never holds back the rest. An Incident left with no Publication to support it is left out. Each one
 * dropped is reported through `warn`.
 */
function withWebLinks(incidents: ExportableIncident[], warn: (message: string) => void): ExportableIncident[] {
  return incidents.flatMap((incident) => {
    const publications = incident.publications.filter(({ url }) => {
      if (!isWebUrl(url)) warn(`Incident ${incident.id}: left a Publication out of the export, its link is not http or https: ${url}`);
      return isWebUrl(url);
    });
    if (publications.length === 0) {
      warn(`Incident ${incident.id}: left out of the export, no Publication with an http or https link supports it.`);
      return [];
    }
    return [{ ...incident, publications }];
  });
}

/**
 * Exports an urban area's confirmed Incidents to its static file, each with its detail and the
 * Publications that support it. It covers the last `EXPORT_WINDOW_MONTHS` months, since the web downloads the
 * file whole: an older Incident stays stored but is left out, and `olderThanWindow` counts them. A
 * Publication whose link is not http or https is left out, and so is an Incident left with none (see
 * `withWebLinks`), reported through `warn`. The rest is validated against the shared schema before writing:
 * if it still does not comply, or the urban area is not loaded, it fails without touching the target.
 */
export const exportIncidents =
  (repo: IncidentRepository, target: ExportTarget, now: () => Date = () => new Date(), warn: (message: string) => void = console.warn) =>
  async (slug: string): Promise<IncidentExport & { olderThanWindow: number }> => {
    const stored = await repo.exportable(slug);
    if (!stored) {
      throw new UrbanAreaNotLoaded(`No urban area "${slug}" is loaded; nothing was exported.`);
    }
    const generatedAt = now().toISOString();
    const recent = stored.filter(({ occurredOn }) => isWithinMonths(occurredOn, generatedAt, EXPORT_WINDOW_MONTHS));
    const incidents = withWebLinks(recent, warn);
    const result = incidentExportSchema.safeParse({
      version: EXPORT_SCHEMA_VERSION,
      urbanArea: slug,
      generatedAt,
      incidents: incidents.map(({ coordinates, ...incident }) => ({
        ...incident,
        // A model may leave the title empty; the crime type's label is neutral too.
        title: incident.title || CRIME_TYPES[incident.crimeType]?.label,
        // Nor does an empty locality name any town.
        locality: incident.locality || null,
        coordinates: [coordinates.longitude, coordinates.latitude],
      })),
    });
    if (!result.success) {
      throw new InvalidExport(`The export of ${slug} does not match the schema: ${result.error.message}`);
    }
    await target.writeIncidents(slug, result.data);
    return { ...result.data, olderThanWindow: stored.length - recent.length };
  };
