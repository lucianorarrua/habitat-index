export { type AreaPolygon, cellAt, type LayerGrid, spreadOver } from "./domain/grid.ts";
export { ageWeight, type ComputedCell, computeSecurityIndex, type Contribution, type WeightedIncident } from "./domain/security-index.ts";
export type { LayerAreaRepository, LayerExportTarget } from "./domain/ports.ts";
export { analyzeSecurityIndex, type BandChanges, type SecurityIndexAnalysis } from "./application/analyze-security-index.ts";
export { exportSecurityLayer, InvalidSecurityIndexParameters } from "./application/export-security-layer.ts";
export { CensusNotLoaded } from "./application/layer-grid.ts";
export { drizzleLayerAreaRepository } from "./infrastructure/drizzle-area-repository.ts";
export { fileLayerExportTarget } from "./infrastructure/file-export-target.ts";
