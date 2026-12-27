import type { LayerZone } from "@habitat/shared";
import { cellArea, UNITS } from "h3-js";
import type { Outline } from "./chosen-on-map.ts";
import type { GroundLayer } from "./ground-layer.ts";

/** The Zone (Zona) a Cell belongs to; none when it has no Band. */
export const findZone = ({ zones }: Pick<GroundLayer, "zones">, h3: string): LayerZone | undefined => zones.find(({ cells }) => cells.includes(h3));

/** The border of a Zone when it is the chosen one, with that of its holes. */
export const zoneOutline = ({ outline }: LayerZone): Outline => ({ type: "Polygon", coordinates: outline });

export const zoneArea = ({ cells }: LayerZone): number => cells.reduce((total, h3) => total + cellArea(h3, UNITS.km2), 0);

/**
 * The lowest and the highest value of the Cells of a Zone: their weighted sum (Suma ponderada) or their price. They are
 * never added up: one Incident, or one listing, counts in several of them.
 */
export function zoneRange<Cell extends { h3: string }>(cells: readonly Cell[], zone: LayerZone, valueOf: (cell: Cell) => number | null): [lowest: number, highest: number] {
  const own = new Set(zone.cells);
  const values = cells.flatMap((cell) => (own.has(cell.h3) ? (valueOf(cell) ?? []) : []));
  return [Math.min(...values), Math.max(...values)];
}
