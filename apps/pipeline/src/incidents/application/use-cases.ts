import { EXPORT_SCHEMA_VERSION, type IncidentExport, incidentExportSchema } from "@habitat/shared";
import type { NewIncident } from "../domain/incident.ts";
import type { ExportTarget, IncidentRepository } from "../domain/ports.ts";

export const recordIncident = (repo: IncidentRepository) => (incident: NewIncident) => repo.record(incident);

export const listExtractedIncidents = (repo: IncidentRepository) => () => repo.extracted();

export const hasIncidents = (repo: IncidentRepository) => () => repo.hasAny();

export class InvalidExport extends Error {}

/** Exporting an urban area that is not loaded is an error, not an empty file. */
export class UrbanAreaNotLoaded extends Error {}

/**
 * Exports an urban area's Incidents to its static file. The content is validated against the shared
 * schema before writing: if it does not comply, or the urban area is not loaded, it fails without
 * touching the target.
 */
export const exportIncidents =
  (repo: IncidentRepository, target: ExportTarget) =>
  async (slug: string): Promise<IncidentExport> => {
    const incidents = await repo.withinUrbanArea(slug);
    if (!incidents) {
      throw new UrbanAreaNotLoaded(`No urban area "${slug}" is loaded; nothing was exported.`);
    }
    const result = incidentExportSchema.safeParse({
      version: EXPORT_SCHEMA_VERSION,
      urbanArea: slug,
      generatedAt: new Date().toISOString(),
      incidents: incidents.map(({ id, crimeType, occurredOn, coordinates }) => ({
        id,
        crimeType,
        occurredOn,
        coordinates: [coordinates.longitude, coordinates.latitude],
      })),
    });
    if (!result.success) {
      throw new InvalidExport(`The export of ${slug} does not match the schema: ${result.error.message}`);
    }
    await target.writeIncidents(slug, result.data);
    return result.data;
  };
