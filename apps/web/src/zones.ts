import type { SecurityLayerExport, LayerZone } from "@habitat/shared";
import { cellArea, UNITS } from "h3-js";
import type { Outline } from "./chosen-on-map.ts";

/** The Zone (Zona) a Cell belongs to; none when it has no Band. */
export const findZone = ({ zones }: SecurityLayerExport, h3: string): LayerZone | undefined => zones.find(({ cells }) => cells.includes(h3));

/** The border of a Zone when it is the chosen one, with that of its holes. */
export const zoneOutline = ({ outline }: LayerZone): Outline => ({ type: "Polygon", coordinates: outline });

/**
 * The surface of a Zone, and the lowest and the highest weighted sum of its Cells. They are not added up: one
 * Incident counts in several of them.
 */
export function zoneSummary({ cells }: SecurityLayerExport, zone: LayerZone): { km2: number; lowest: number; highest: number } {
  const own = new Set(zone.cells);
  const sums = cells.flatMap(({ h3, weightedSum }) => (weightedSum !== null && own.has(h3) ? [weightedSum] : []));
  return {
    km2: zone.cells.reduce((total, h3) => total + cellArea(h3, UNITS.km2), 0),
    lowest: Math.min(...sums),
    highest: Math.max(...sums),
  };
}
