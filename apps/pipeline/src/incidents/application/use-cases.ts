import { CRIME_TYPES, EXPORT_SCHEMA_VERSION, type IncidentExport, incidentExportSchema, isWebUrl, TIME_ZONE } from "@habitat/shared";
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

/** How far back the map goes, in years: a note about a trial may tell a crime from long before. */
const EXPORTED_YEARS = 2;

/** The oldest day exported, as `YYYY-MM-DD`: today's date in Santa Fe, 24 months ago. */
function oldestExportedDay(now: Date): string {
  const [year, ...monthAndDay] = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now).split("-");
  return [Number(year) - EXPORTED_YEARS, ...monthAndDay].join("-");
}

/**
 * Exports an urban area's confirmed Incidents to its static file, each with its detail and the
 * Publications that support it. A Publication whose link is not http or https is left out, and so is an
 * Incident left with none (see `withWebLinks`), reported through `warn`. One that happened more than 24 months ago stays stored but is not exported. The rest is validated against
 * the shared schema before writing: if it still does not comply, or the urban area is not loaded, it
 * fails without touching the target.
 */
export const exportIncidents =
  (repo: IncidentRepository, target: ExportTarget, now: () => Date = () => new Date(), warn: (message: string) => void = console.warn) =>
  async (slug: string): Promise<IncidentExport> => {
    const stored = await repo.exportable(slug);
    if (!stored) {
      throw new UrbanAreaNotLoaded(`No urban area "${slug}" is loaded; nothing was exported.`);
    }
    const oldest = oldestExportedDay(now());
    const incidents = withWebLinks(stored.filter(({ occurredOn }) => occurredOn >= oldest), warn);
    const result = incidentExportSchema.safeParse({
      version: EXPORT_SCHEMA_VERSION,
      urbanArea: slug,
      generatedAt: now().toISOString(),
      incidents: incidents.map(({ coordinates, ...incident }) => ({
        ...incident,
        // A model may leave the title empty; the crime type's label is neutral too.
        title: incident.title || CRIME_TYPES[incident.crimeType]?.label,
        coordinates: [coordinates.longitude, coordinates.latitude],
      })),
    });
    if (!result.success) {
      throw new InvalidExport(`The export of ${slug} does not match the schema: ${result.error.message}`);
    }
    await target.writeIncidents(slug, result.data);
    return result.data;
  };
