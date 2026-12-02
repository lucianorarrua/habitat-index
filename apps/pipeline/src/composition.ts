import type { Db } from "@habitat/db";
import { drizzleIncidentRepository, exportIncidents, fileExportTarget, hasIncidents, recordIncident } from "./incidents/index.ts";
import { drizzleUrbanAreaRepository, isWithinUrbanArea, loadUrbanArea } from "./urban-areas/index.ts";

export type PipelineOptions = {
  /** Folder where the static exports are written; resolved on every write. */
  exportDirectory: () => string;
};

/** The only place where adapters are injected into the use cases. */
export function createPipeline(db: Db, { exportDirectory }: PipelineOptions) {
  const urbanAreas = drizzleUrbanAreaRepository(db);
  const incidents = drizzleIncidentRepository(db);
  return {
    loadUrbanArea: loadUrbanArea(urbanAreas),
    isWithinUrbanArea: isWithinUrbanArea(urbanAreas),
    recordIncident: recordIncident(incidents),
    hasIncidents: hasIncidents(incidents),
    exportIncidents: exportIncidents(incidents, fileExportTarget(exportDirectory)),
  };
}

export type Pipeline = ReturnType<typeof createPipeline>;
