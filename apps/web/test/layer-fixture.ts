import { type SecurityCell, type SecurityIndexParameters, SECURITY_LAYER_SCHEMA_VERSION, type SecurityLayerExport, type LayerZone } from "@habitat/shared";

type BandedCell = Extract<SecurityCell, { status: "banded" }>;

export const banded = (h3: string, over: Partial<BandedCell> = {}): SecurityCell => ({
  h3, status: "banded", band: 1, weightedSum: 9.5, incidentCount: 3, ownIncidentCount: 1, topIncidents: [], ...over,
});

export const withoutBand = (h3: string, status: "insufficient_data" | "non_residential", incidentCount = 0, ownIncidentCount = 0): SecurityCell => ({
  h3, status, band: null, weightedSum: null, incidentCount, ownIncidentCount, topIncidents: [],
});

/** Any closed outline: only a test about the drawing of a Zone needs its real one. */
export const OUTLINE: LayerZone["outline"] = [[[-60.71, -31.63], [-60.7, -31.63], [-60.7, -31.64], [-60.71, -31.63]]];

/** Each Cell with a Band as a Zone of its own. */
export const zonesOf = (cells: SecurityCell[]): LayerZone[] => cells.flatMap(({ h3, band }) => (band === null ? [] : [{ band, cells: [h3], outline: OUTLINE }]));

type Changes = Partial<Omit<SecurityLayerExport, "cells" | "parameters">> & { parameters?: Partial<SecurityIndexParameters> };

/** An exported Layer with these Cells, valid unless a test changes it not to be. */
export const layerOf = (cells: SecurityCell[], { parameters, ...changes }: Changes = {}): SecurityLayerExport => ({
  version: SECURITY_LAYER_SCHEMA_VERSION,
  urbanArea: "gran-santa-fe",
  generatedAt: "2026-12-24T16:18:24.347Z",
  parameters: {
    h3Resolution: 8,
    neighborRingWeights: [0.5],
    minWeightedData: 2,
    minDwellingsPerKm2: 10,
    halfLifeMonths: 12,
    cutoffMonths: 24,
    bandScale: { kind: "quantiles", count: 5 },
    neighborhoodRadiusMeters: 800,
    ...parameters,
  },
  sources: [],
  cells,
  zones: zonesOf(cells),
  ...changes,
});
