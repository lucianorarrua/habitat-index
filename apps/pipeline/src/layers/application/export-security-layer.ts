import {
  CRIME_TYPES,
  type ExportedIncident,
  type IncidentExport,
  type LayerSource,
  SECURITY_LAYER_SCHEMA_VERSION,
  type SecurityIndexParameters,
  securityIndexParametersSchema,
  type SecurityLayerExport,
  securityLayerExportSchema,
  TOP_INCIDENTS,
} from "@habitat/shared";
import { cellAt, type LayerGrid } from "../domain/grid.ts";
import type { LayerAreaRepository, LayerExportTarget } from "../domain/ports.ts";
import { type ComputedCell, computeSecurityIndex, type WeightedIncident } from "../domain/security-index.ts";
import { zonesOf } from "../domain/zones.ts";
import { loadLayerGrid } from "./layer-grid.ts";

/** The urban area configures its security index with values it cannot be computed with. */
export class InvalidSecurityIndexParameters extends Error {}

export class InvalidLayerExport extends Error {}

/** Whether an Incident's point is only that of its neighborhood, not of where it happened. */
export const isPlacedByNeighborhood = ({ geocodedPrecision }: ExportedIncident): boolean => geocodedPrecision === "neighborhood";

/**
 * The exported Incidents that count for the index. One placed only at its neighborhood is left out, since its point is not
 * where it happened, and so is one a reviewer confirmed with the crime type `otro`, which has no severity.
 */
export function countedIncidents(incidents: ExportedIncident[], resolution: number): WeightedIncident[] {
  return incidents.flatMap((incident) => {
    const { id, crimeType, occurredOn, coordinates: [longitude, latitude] } = incident;
    const { severity } = CRIME_TYPES[crimeType];
    if (isPlacedByNeighborhood(incident) || severity === null) return [];
    return [{ id, severity, occurredOn, placedIn: [{ cell: cellAt({ longitude, latitude }, resolution), share: 1 }] }];
  });
}

/** All that an urban area's security index is computed from, for a set of exported Incidents. */
export type SecurityIndexInputs = {
  parameters: SecurityIndexParameters;
  /** The Incidents that count, as the exported Layer counts them. */
  counted: WeightedIncident[];
  /** The Cells it is computed over, those that the urban area touches, and which of them are non-residential. */
  grid: LayerGrid;
  /** The census that tells which those are, to credit it. */
  census: LayerSource;
  /** Computes the index as the exported Layer does, given `counted`, or given those Incidents altered. */
  compute(incidents: WeightedIncident[]): ComputedCell[];
};

/**
 * Gathers what the security index is computed from. The exported Layer and the analysis both start here, so that
 * the analysis always measures the index that is exported. It fails when the configuration is not valid, or
 * when the urban area or its census is not loaded.
 */
export const securityIndexInputs =
  (areas: LayerAreaRepository, configured: SecurityIndexParameters) =>
  async ({ urbanArea, generatedAt, incidents }: IncidentExport): Promise<SecurityIndexInputs> => {
    const checked = securityIndexParametersSchema.safeParse(configured);
    if (!checked.success) {
      const reasons = checked.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`).join("; ");
      throw new InvalidSecurityIndexParameters(`The security index of ${urbanArea} is not configured right, so it was not computed. ${reasons}.`);
    }
    const parameters = checked.data;
    const counted = countedIncidents(incidents, parameters.h3Resolution);
    const placed = counted.flatMap(({ placedIn }) => placedIn.map(({ cell }) => cell));
    const { grid, census } = await loadLayerGrid(areas)(urbanArea, parameters, placed);
    return { parameters, counted, grid, census, compute: (altered) => computeSecurityIndex(grid, altered, parameters, generatedAt) };
  };

/**
 * Computes an urban area's security Layer (Capa) from an Incidents export and writes it to its static file. It is
 * given that export, not a set of its own, so every Incident that counts can be opened on the map, and both files
 * carry the same date. It fails without touching the target when the configuration or the result is not valid, or
 * when the urban area or its census is not loaded.
 */
export const exportSecurityLayer =
  (areas: LayerAreaRepository, target: LayerExportTarget, configured: SecurityIndexParameters) =>
  async (incidentExport: IncidentExport): Promise<SecurityLayerExport> => {
    const { urbanArea, generatedAt } = incidentExport;
    const { parameters, counted, census, compute } = await securityIndexInputs(areas, configured)(incidentExport);
    const cells = compute(counted);

    const result = securityLayerExportSchema.safeParse({
      version: SECURITY_LAYER_SCHEMA_VERSION,
      urbanArea,
      generatedAt,
      parameters,
      sources: [census],
      cells: cells.map(({ contributions, ...cell }) => ({ ...cell, incidentCount: contributions.length, topIncidents: contributions.slice(0, TOP_INCIDENTS) })),
      zones: zonesOf(cells),
    } satisfies SecurityLayerExport);
    if (!result.success) throw new InvalidLayerExport(`The security Layer of ${urbanArea} does not match the schema: ${result.error.message}`);
    await target.writeSecurityLayer(urbanArea, result.data);
    return result.data;
  };
