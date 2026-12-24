import type { Point } from "@habitat/shared";
import { cellToLatLng, greatCircleDistance, latLngToCell, POLYGON_TO_CELLS_FLAGS, polygonToCellsExperimental } from "h3-js";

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

/**
 * An Incident known only by its neighborhood, placed in equal parts in the Cells of `grid` with their center less than
 * `radiusMeters` from its point, or whole in the point's own Cell when there is none. An approximation, since the
 * neighborhoods have no polygons. The shares add up to 1, so it weighs as much as any other Incident.
 */
export function spreadOver(grid: Iterable<string>, point: Point, radiusMeters: number, resolution: number): { cell: string; share: number }[] {
  const near = [...grid].filter((cell) => greatCircleDistance([point.latitude, point.longitude], cellToLatLng(cell), "m") < radiusMeters);
  const cells = near.length > 0 ? near : [cellAt(point, resolution)];
  return cells.map((cell) => ({ cell, share: 1 / cells.length }));
}
