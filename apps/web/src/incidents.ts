import { type IncidentExport, incidentExportSchema } from "@habitat/shared";
import { publicPath } from "./public-path.ts";

/** What a visitor reads when the Incidents cannot be loaded; the detail goes to the console. */
export const LOAD_ERROR_MESSAGE = "No pudimos cargar los hechos. Probá de nuevo.";

/**
 * Reads an urban area's static Incidents export and validates it against the shared schema. Any failure
 * throws an error whose message is `LOAD_ERROR_MESSAGE`, with the detail as its `cause`.
 */
export async function loadIncidents(urbanArea: string): Promise<IncidentExport> {
  try {
    const path = publicPath(`data/${urbanArea}/incidents.json`);
    const response = await fetch(path);
    if (!response.ok) throw new Error(`GET ${path} answered ${response.status}`);
    return incidentExportSchema.parse(await response.json());
  } catch (cause) {
    throw new Error(LOAD_ERROR_MESSAGE, { cause });
  }
}
