import { type IncidentExport, incidentExportSchema } from "@habitat/shared";

/** Reads an urban area's static Incidents export and validates it against the shared schema. */
export async function loadIncidents(urbanArea: string): Promise<IncidentExport> {
  const response = await fetch(`/data/${urbanArea}/incidents.json`);
  // User-facing copy stays in Spanish.
  if (!response.ok) throw new Error(`No se pudo leer la exportación de ${urbanArea} (${response.status}).`);
  return incidentExportSchema.parse(await response.json());
}
