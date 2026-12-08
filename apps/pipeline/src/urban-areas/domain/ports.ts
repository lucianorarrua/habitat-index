import type { Point, UrbanAreaExport } from "@habitat/shared";
import type { LoadedUrbanArea, UrbanArea } from "./urban-area.ts";

export interface UrbanAreaRepository {
  save(urbanArea: UrbanArea): Promise<void>;
  contains(slug: string, point: Point): Promise<boolean>;
  /** The loaded urban area with that slug, or `undefined` when none is loaded. */
  find(slug: string): Promise<LoadedUrbanArea | undefined>;
}

export interface UrbanAreaExportTarget {
  writeUrbanArea(slug: string, content: UrbanAreaExport): Promise<void>;
}
