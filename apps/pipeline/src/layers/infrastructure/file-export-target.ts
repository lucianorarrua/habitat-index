import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { LayerExportTarget } from "../domain/ports.ts";

/**
 * Writes `<directory>/<slug>/security-layer.json` and `housing-cost-layer.json`, next to the urban area's `incidents.json`.
 * Each one takes the place of the old one only once it is whole, so a write that fails halfway leaves that one as it was.
 */
export function fileLayerExportTarget(directory: () => string): LayerExportTarget {
  // With no indentation: a Layer holds hundreds of Cells, thousands at a finer resolution, and the web downloads it whole.
  const write = async (slug: string, name: string, content: unknown) => {
    const folder = join(directory(), slug);
    await mkdir(folder, { recursive: true });
    // In the same folder: a rename replaces the file at once only within one file system.
    const temporary = join(folder, `.${name}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, `${JSON.stringify(content)}\n`);
      await rename(temporary, join(folder, name));
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  };
  return {
    writeSecurityLayer: (slug, content) => write(slug, "security-layer.json", content),
    writeHousingCostLayer: (slug, content) => write(slug, "housing-cost-layer.json", content),
  };
}
