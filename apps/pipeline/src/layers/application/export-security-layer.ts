import {
  CRIME_TYPES,
  type ExportedIncident,
  type IncidentExport,
  SECURITY_LAYER_SCHEMA_VERSION,
  type SecurityIndexParameters,
  securityIndexParametersSchema,
  type SecurityLayerExport,
  securityLayerExportSchema,
  TOP_INCIDENTS,
} from "@habitat/shared";
import { cellAt } from "../domain/grid.ts";
import type { LayerAreaRepository, LayerExportTarget } from "../domain/ports.ts";
import { computeSecurityIndex, type WeightedIncident } from "../domain/security-index.ts";
import { loadLayerGrid } from "./layer-grid.ts";

/** The urban area configures its security index with values it cannot be computed with. */
export class InvalidSecurityIndexParameters extends Error {}

export class InvalidLayerExport extends Error {}

/**
 * The exported Incidents that count for the index. One placed only at its barrio is left out, since its point is not
 * where it happened, and so is one a reviewer confirmed with the crime type `otro`, which has no severity.
 */
export function countedIncidents(incidents: ExportedIncident[], resolution: number): WeightedIncident[] {
  return incidents.flatMap(({ id, crimeType, occurredOn, geocodedPrecision, coordinates: [longitude, latitude] }) => {
    const { severity } = CRIME_TYPES[crimeType];
    if (geocodedPrecision === "neighborhood" || severity === null) return [];
    return [{ id, severity, occurredOn, placedIn: [{ cell: cellAt({ longitude, latitude }, resolution), share: 1 }] }];
  });
}

/**
 * Computes an urban area's security Layer (Capa) from an Incidents export and writes it to its static file. It is
 * given that export, not a set of its own, so every Incident that counts can be opened on the map, and both files
 * carry the same date. It fails without touching the target when the configuration or the result is not valid, or
 * when the urban area or its census is not loaded.
 */
export const exportSecurityLayer =
  (areas: LayerAreaRepository, target: LayerExportTarget, configured: SecurityIndexParameters) =>
  async ({ urbanArea, generatedAt, incidents }: IncidentExport): Promise<SecurityLayerExport> => {
    const checked = securityIndexParametersSchema.safeParse(configured);
    if (!checked.success) {
      const reasons = checked.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`).join("; ");
      throw new InvalidSecurityIndexParameters(`The security index of ${urbanArea} is not configured right, so its Layer was not exported. ${reasons}.`);
    }
    const parameters = checked.data;
    const counted = countedIncidents(incidents, parameters.h3Resolution);
    const placed = counted.flatMap(({ placedIn }) => placedIn.map(({ cell }) => cell));
    const { grid, census } = await loadLayerGrid(areas)(urbanArea, parameters, placed);
    const cells = computeSecurityIndex(grid, counted, parameters, generatedAt);

    const result = securityLayerExportSchema.safeParse({
      version: SECURITY_LAYER_SCHEMA_VERSION,
      urbanArea,
      generatedAt,
      parameters,
      sources: [census],
      cells: cells.map(({ contributions, ...cell }) => ({ ...cell, incidentCount: contributions.length, topIncidents: contributions.slice(0, TOP_INCIDENTS) })),
    } satisfies SecurityLayerExport);
    if (!result.success) throw new InvalidLayerExport(`The security Layer of ${urbanArea} does not match the schema: ${result.error.message}`);
    await target.writeSecurityLayer(urbanArea, result.data);
    return result.data;
  };
