import type { Point, UrbanAreaExport } from "@habitat/shared";
import type { Census } from "./census.ts";
import type { LoadedUrbanArea, UrbanArea } from "./urban-area.ts";

export interface UrbanAreaRepository {
  save(urbanArea: UrbanArea): Promise<void>;
  contains(slug: string, point: Point): Promise<boolean>;
  /** The loaded urban area with that slug, or `undefined` when none is loaded. */
  find(slug: string): Promise<LoadedUrbanArea | undefined>;
}

export interface CensusRepository {
  /** Replaces the urban area's census tracts and their source. The urban area has to be loaded. */
  save(slug: string, census: Census): Promise<void>;
  /** The urban area's tracts, sorted by code, or `undefined` when none are loaded. */
  find(slug: string): Promise<Census | undefined>;
}

export interface UrbanAreaExportTarget {
  writeUrbanArea(slug: string, content: UrbanAreaExport): Promise<void>;
}
