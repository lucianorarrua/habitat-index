import type { IncidentExport } from "@habitat/shared";
import type { Incident, NewIncident } from "./incident.ts";

export interface IncidentRepository {
  record(incident: NewIncident): Promise<Incident>;
  /**
   * Incidents whose location falls inside the urban area's polygon, or `undefined` when no urban
   * area with that slug is loaded (so an unknown slug is never mistaken for an empty one).
   */
  withinUrbanArea(slug: string): Promise<Incident[] | undefined>;
  hasAny(): Promise<boolean>;
}

/** Where each urban area's static Incidents file ends up. */
export interface ExportTarget {
  writeIncidents(slug: string, content: IncidentExport): Promise<void>;
}
