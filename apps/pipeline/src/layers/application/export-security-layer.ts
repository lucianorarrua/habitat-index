import {
  CRIME_TYPES,
  type ExportedIncident,
  type IncidentExport,
  type LayerSource,
  type Point,
  SECURITY_LAYER_SCHEMA_VERSION,
  type SecurityIndexParameters,
  securityIndexParametersSchema,
  type SecurityLayerExport,
  securityLayerExportSchema,
  TOP_INCIDENTS,
} from "@habitat/shared";
import { cellAt, type LayerGrid, spreadOver } from "../domain/grid.ts";
import type { LayerAreaRepository, LayerExportTarget } from "../domain/ports.ts";
import { type ComputedCell, computeSecurityIndex, type WeightedIncident } from "../domain/security-index.ts";
import { zonesOf } from "../domain/zones.ts";
import { checkedParameters, InvalidLayerExport, loadLayerGrid } from "./layer-grid.ts";

/** Whether an Incident's point is only that of its neighborhood, not of where it happened. */
export const isPlacedByNeighborhood = ({ geocodedPrecision }: ExportedIncident): boolean => geocodedPrecision === "neighborhood";

const pointOf = ({ coordinates: [longitude, latitude] }: ExportedIncident): Point => ({ longitude, latitude });

/**
 * The exported Incidents that count for the index. One placed only at its neighborhood is spread over the Cells around,
 * since its point is not where it happened, or left out when the radius is 0. Always left out are one that lies anywhere on
 * its street though its note says where, which would weigh on a Cell it may be far from, and one a reviewer confirmed
 * with the crime type `otro`, which has no severity.
 */
export function countedIncidents(
  incidents: ExportedIncident[],
  cells: ReadonlySet<string>,
  { h3Resolution, neighborhoodRadiusMeters }: Pick<SecurityIndexParameters, "h3Resolution" | "neighborhoodRadiusMeters">,
): WeightedIncident[] {
  // Every Incident of a neighborhood has the same point, and spreading it measures the distance to all the Cells.
  const spreads = new Map<string, WeightedIncident["placedIn"]>();
  const spread = (point: Point) => {
    const key = `${point.longitude},${point.latitude}`;
    const placedIn = spreads.get(key) ?? spreadOver(cells, point, neighborhoodRadiusMeters, h3Resolution);
    spreads.set(key, placedIn);
    return placedIn;
  };
  return incidents.flatMap((incident) => {
    const { id, crimeType, occurredOn } = incident;
    const { severity } = CRIME_TYPES[crimeType];
    const byNeighborhood = isPlacedByNeighborhood(incident);
    if (severity === null || incident.isAnywhereOnStreet || (byNeighborhood && neighborhoodRadiusMeters === 0)) return [];
    const point = pointOf(incident);
    return [{ id, severity, occurredOn, placedIn: byNeighborhood ? spread(point) : [{ cell: cellAt(point, h3Resolution), share: 1 }] }];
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
    const parameters = checkedParameters(securityIndexParametersSchema, configured, `The security index of ${urbanArea}`);
    const placed = incidents.map((incident) => cellAt(pointOf(incident), parameters.h3Resolution));
    const { grid, census } = await loadLayerGrid(areas)(urbanArea, parameters, placed);
    const counted = countedIncidents(incidents, grid.cells, parameters);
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
    // One known only by neighborhood is in no Cell for sure, so it is not said to be in any.
    const byNeighborhood = new Set(incidentExport.incidents.filter(isPlacedByNeighborhood).map(({ id }) => id));
    const cellOf = new Map(counted.filter(({ id }) => !byNeighborhood.has(id)).map(({ id, placedIn }) => [id, placedIn[0]!.cell]));

    const result = securityLayerExportSchema.safeParse({
      version: SECURITY_LAYER_SCHEMA_VERSION,
      urbanArea,
      generatedAt,
      parameters,
      sources: [census],
      cells: cells.map(({ contributions, ...cell }) => ({
        ...cell,
        incidentCount: contributions.length,
        ownIncidentCount: contributions.filter(({ id }) => cellOf.get(id) === cell.h3).length,
        topIncidents: contributions.slice(0, TOP_INCIDENTS),
      })),
      zones: zonesOf(cells),
    } satisfies SecurityLayerExport);
    if (!result.success) throw new InvalidLayerExport(`The security Layer of ${urbanArea} does not match the schema: ${result.error.message}`);
    await target.writeSecurityLayer(urbanArea, result.data);
    return result.data;
  };
