export { type AreaPolygon, cellAt, cellsTouching, spreadOver } from "./domain/grid.ts";
export { ageWeight, type ComputedCell, computeSecurityIndex, type Contribution, type WeightedIncident } from "./domain/security-index.ts";
export type { LayerAreaRepository, LayerExportTarget } from "./domain/ports.ts";
export { analyzeSecurityIndex, type BandChanges, NEIGHBORHOOD_RADIUS_METERS, type SecurityIndexAnalysis } from "./application/analyze-security-index.ts";
export {
  countedIncidents,
  exportSecurityLayer,
  InvalidLayerExport,
  InvalidSecurityIndexParameters,
  LayerAreaNotLoaded,
} from "./application/export-security-layer.ts";
export { drizzleLayerAreaRepository } from "./infrastructure/drizzle-area-repository.ts";
export { fileLayerExportTarget } from "./infrastructure/file-export-target.ts";
