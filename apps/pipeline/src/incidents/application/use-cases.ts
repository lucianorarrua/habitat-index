import { CRIME_TYPES, EXPORT_SCHEMA_VERSION, type IncidentExport, incidentExportSchema } from "@habitat/shared";
import type { ExportTarget, IncidentRepository } from "../domain/ports.ts";

export const listExtractedIncidents = (repo: IncidentRepository) => () => repo.extracted();

export class InvalidExport extends Error {}

/** Exporting an urban area that is not loaded is an error, not an empty file. */
export class UrbanAreaNotLoaded extends Error {}

/**
 * Exports an urban area's confirmed Incidents to its static file, each with its detail and the
 * Publications that support it. The content is validated against the shared schema before writing: if
 * it does not comply, or the urban area is not loaded, it fails without touching the target.
 */
export const exportIncidents =
  (repo: IncidentRepository, target: ExportTarget, now: () => Date = () => new Date()) =>
  async (slug: string): Promise<IncidentExport> => {
    const incidents = await repo.exportable(slug);
    if (!incidents) {
      throw new UrbanAreaNotLoaded(`No urban area "${slug}" is loaded; nothing was exported.`);
    }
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
