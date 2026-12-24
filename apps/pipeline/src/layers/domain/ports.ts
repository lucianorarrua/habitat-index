import type { SecurityLayerExport } from "@habitat/shared";
import type { AreaPolygon } from "./grid.ts";

export interface LayerAreaRepository {
  /** The polygon of the loaded urban area, or `undefined` when none with that slug is loaded. */
  polygon(slug: string): Promise<AreaPolygon | undefined>;
}

/** Where each urban area's static Layers end up. */
export interface LayerExportTarget {
  writeSecurityLayer(slug: string, content: SecurityLayerExport): Promise<void>;
}
