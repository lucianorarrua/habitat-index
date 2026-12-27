import type { HousingCostLayerExport, LayerSource, SecurityLayerExport } from "@habitat/shared";
import type { AreaPolygon } from "./grid.ts";
import type { ListingReading } from "./listings.ts";

export interface LayerAreaRepository {
  /** The polygon of the loaded urban area, or `undefined` when none with that slug is loaded. */
  polygon(slug: string): Promise<AreaPolygon | undefined>;
  /**
   * The dwellings per km² of the part of each Cell inside the urban area, taking those of each census tract as spread
   * evenly over its surface, and the census they come from; `undefined` when no tract is loaded. It leaves out a Cell
   * that has no surface inside: it has no density.
   */
  dwellingDensity(slug: string, cells: Iterable<string>): Promise<{ source: LayerSource; dwellingsPerKm2: Map<string, number> } | undefined>;
}

/** Where the listings come from. Another source is another adapter. */
export interface ListingReader {
  /** Every listing active on a day, for sale; `UnusableListings` when it cannot tell them. */
  read(): Promise<ListingReading>;
}

/** Where each urban area's static Layers end up. */
export interface LayerExportTarget {
  writeSecurityLayer(slug: string, content: SecurityLayerExport): Promise<void>;
  writeHousingCostLayer(slug: string, content: HousingCostLayerExport): Promise<void>;
}
