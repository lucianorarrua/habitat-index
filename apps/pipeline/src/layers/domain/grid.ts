import type { Point } from "@habitat/shared";
import { latLngToCell, POLYGON_TO_CELLS_FLAGS, polygonToCellsExperimental } from "h3-js";

/** The [longitude, latitude] rings of an urban area's polygon, as in a GeoJSON MultiPolygon. */
export type AreaPolygon = [number, number][][][];

/**
 * The Cells (Celdas) of an urban area, which every Layer is computed over. In the non-residential ones hardly anybody
 * lives: a Layer gives them no Band and leaves them out of its scale, or they would move everybody else's.
 */
export type LayerGrid = { cells: ReadonlySet<string>; nonResidential: ReadonlySet<string> };

/** Every H3 Cell the polygon touches, not only those with their center inside: no point of the area is left with no Cell. */
export const cellsTouching = (polygon: AreaPolygon, resolution: number): Set<string> =>
  new Set(polygon.flatMap((rings) => polygonToCellsExperimental(rings, resolution, POLYGON_TO_CELLS_FLAGS.containmentOverlapping, true)));

export const cellAt = ({ longitude, latitude }: Point, resolution: number): string => latLngToCell(latitude, longitude, resolution);
