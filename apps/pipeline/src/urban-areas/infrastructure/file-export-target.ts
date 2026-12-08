import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { UrbanAreaExportTarget } from "../domain/ports.ts";

/** Writes `<directory>/<slug>/urban-area.json`, next to the urban area's `incidents.json`. */
export function fileUrbanAreaExportTarget(directory: () => string): UrbanAreaExportTarget {
  return {
    async writeUrbanArea(slug, content) {
      const folder = join(directory(), slug);
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, "urban-area.json"), `${JSON.stringify(content, null, 2)}\n`);
    },
  };
}
