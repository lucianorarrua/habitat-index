import { type UrbanAreaExport, urbanAreaExportSchema } from "@habitat/shared";
import { publicPath } from "./public-path.ts";

/** Reads an urban area's static export (its name and the source of its polygon) and validates it against the shared schema. */
export async function loadUrbanArea(urbanArea: string): Promise<UrbanAreaExport> {
  const response = await fetch(publicPath(`data/${urbanArea}/urban-area.json`));
  // User-facing copy stays in Spanish.
  if (!response.ok) throw new Error(`No se pudo leer el núcleo ${urbanArea} (${response.status}).`);
  return urbanAreaExportSchema.parse(await response.json());
}
