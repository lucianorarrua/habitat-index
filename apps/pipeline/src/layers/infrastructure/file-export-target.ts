import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { LayerExportTarget } from "../domain/ports.ts";

/** Writes `<directory>/<slug>/security-layer.json`, next to the urban area's `incidents.json`. */
export function fileLayerExportTarget(directory: () => string): LayerExportTarget {
  return {
    async writeSecurityLayer(slug, content) {
      const folder = join(directory(), slug);
      await mkdir(folder, { recursive: true });
      // With no indentation: it holds hundreds of Cells, thousands at a finer resolution, and the web downloads it whole.
      await writeFile(join(folder, "security-layer.json"), `${JSON.stringify(content)}\n`);
    },
  };
}
