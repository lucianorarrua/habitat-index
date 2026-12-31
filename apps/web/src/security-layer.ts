import { dayOf, type SecurityLayerExport, securityLayerExportSchema } from "@habitat/shared";
import { formatDay } from "./dates.ts";
import { checkCells } from "./ground-layer.ts";
import { publicPath } from "./public-path.ts";

/** What a visitor reads while the Layer is on its way. */
export const LAYER_LOADING_MESSAGE = "Cargando el índice…";
/** What a visitor reads when the Layer cannot be loaded; the detail goes to the console. */
export const LAYER_LOAD_ERROR_MESSAGE = "No pudimos cargar el índice.";

/**
 * What a visitor reads when the Layer was not exported together with the Incidents, as when only the Incidents could
 * be updated: every export gives both files the same instant. Nothing while there are no Incidents to compare it with.
 */
export const layerMismatchMessage = ({ generatedAt }: SecurityLayerExport, incidentsGeneratedAt: string | undefined): string | undefined =>
  incidentsGeneratedAt === undefined || incidentsGeneratedAt === generatedAt
    ? undefined
    : `El índice no se actualizó junto con los hechos: se calculó el ${formatDay(dayOf(generatedAt))}.`;

/** Validates the content of a security Layer's file against the shared schema, and that its Cells exist. */
export function parseSecurityLayer(content: unknown): SecurityLayerExport {
  const layer = securityLayerExportSchema.parse(content);
  checkCells(layer);
  return layer;
}

/**
 * Reads an urban area's static security Layer (Capa del Índice de seguridad) and validates it. Any failure
 * throws an error whose message is `LAYER_LOAD_ERROR_MESSAGE`, with the detail as its `cause`.
 */
export async function loadSecurityLayer(urbanArea: string): Promise<SecurityLayerExport> {
  try {
    const path = publicPath(`data/${urbanArea}/security-layer.json`);
    const response = await fetch(path);
    if (!response.ok) throw new Error(`GET ${path} answered ${response.status}`);
    return parseSecurityLayer(await response.json());
  } catch (cause) {
    throw new Error(LAYER_LOAD_ERROR_MESSAGE, { cause });
  }
}
