import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ExportTarget } from "../domain/ports.ts";

/** Writes `<directory>/<slug>/incidents.json`. */
export function fileExportTarget(directory: () => string): ExportTarget {
  return {
    async writeIncidents(slug, content) {
      const folder = join(directory(), slug);
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, "incidents.json"), `${JSON.stringify(content, null, 2)}\n`);
    },
  };
}
