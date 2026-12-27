import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { LayerExportTarget } from "../domain/ports.ts";

/** Writes `<directory>/<slug>/security-layer.json` and `housing-cost-layer.json`, next to the urban area's `incidents.json`. */
export function fileLayerExportTarget(directory: () => string): LayerExportTarget {
  // With no indentation: a Layer holds hundreds of Cells, thousands at a finer resolution, and the web downloads it whole.
  const write = async (slug: string, name: string, content: unknown) => {
    const folder = join(directory(), slug);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, name), `${JSON.stringify(content)}\n`);
  };
  return {
    writeSecurityLayer: (slug, content) => write(slug, "security-layer.json", content),
    writeHousingCostLayer: (slug, content) => write(slug, "housing-cost-layer.json", content),
  };
}
