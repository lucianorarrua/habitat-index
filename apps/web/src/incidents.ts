import { type IncidentExport, incidentExportSchema } from "@habitat/shared";

/** What a visitor reads when the Incidents cannot be loaded; the detail goes to the console. */
export const LOAD_ERROR_MESSAGE = "No pudimos cargar los hechos. Probá recargar la página.";

/**
 * Reads an urban area's static Incidents export and validates it against the shared schema. Any failure
 * throws an error whose message is `LOAD_ERROR_MESSAGE`, with the detail as its `cause`.
 */
export async function loadIncidents(urbanArea: string): Promise<IncidentExport> {
  try {
    const response = await fetch(`/data/${urbanArea}/incidents.json`);
    if (!response.ok) throw new Error(`GET /data/${urbanArea}/incidents.json answered ${response.status}`);
    return incidentExportSchema.parse(await response.json());
  } catch (cause) {
    throw new Error(LOAD_ERROR_MESSAGE, { cause });
  }
}
