import { type BandScale, bandCount, type CellStatus, type LayerZone } from "@habitat/shared";
import { cellToBoundary, isValidCell } from "h3-js";
import type { BandLook } from "./bands.ts";

/** What tells how a Cell is painted, in any Layer. */
export type GroundCell = {
  h3: string;
  status: CellStatus;
  band: number | null;
  /** How many Incidents are in the Cell itself; only the security Layer has them. */
  ownIncidentCount?: number;
};

/** Whether a Cell without enough data to be compared has, even so, some Incident in it. */
export const lacksDataWithIncidents = ({ status, ownIncidentCount = 0 }: Pick<GroundCell, "status" | "ownIncidentCount">): boolean => status === "insufficient_data" && ownIncidentCount > 0;

/** What the map and the panels need of any Layer (Capa), whatever its index is. */
export type GroundLayer = {
  parameters: { h3Resolution: number; bandScale: BandScale };
  cells: readonly GroundCell[];
  zones: LayerZone[];
};

/** A Cell as the map paints it: with the colour its Layer gives it, or with none. */
export type PaintedCell = Omit<GroundCell, "band"> & { color: string | null };

/** What the map draws of any Layer, whatever its colours mean. */
export type PaintedLayer = { parameters: { h3Resolution: number }; cells: readonly PaintedCell[]; zones: LayerZone[] };

export const paintCell = ({ band, ...cell }: GroundCell, look: BandLook, bands: number): PaintedCell => ({ ...cell, color: band === null ? null : look.color(band, bands) });

/** A Layer whose colours are those of its Bands. */
export function paintBands({ parameters, cells, zones }: GroundLayer, look: BandLook): PaintedLayer {
  const bands = bandCount(parameters.bandScale);
  return { parameters, cells: cells.map((cell) => paintCell(cell, look, bands)), zones };
}

/** Fails when a Layer names a Cell that does not exist: it could not be drawn. */
export function checkCells({ cells }: Pick<GroundLayer, "cells">) {
  const unknown = cells.find(({ h3 }) => !isValidCell(h3));
  if (unknown) throw new Error(`The Layer names ${unknown.h3}, which is not an H3 cell`);
}

/** Only a Cell with a colour is `banded`; the one with insufficient data is hatched, and crossed when some Incident is in it. */
export type CellProperties = { status: "banded"; color: string } | { status: "insufficient_data"; hatch: "plain" | "crossed" };
export type CellFeatures = {
  type: "FeatureCollection";
  features: { type: "Feature"; geometry: { type: "Polygon"; coordinates: [number, number][][] }; properties: CellProperties }[];
};

/** The outline of a Cell, closed. */
export const ringOf = (h3: string) => cellToBoundary(h3, true) as [number, number][];

/** The Cells as the map draws them. A non-residential one is not there: it looks like the base map, with no mark at all. */
export function cellFeatures({ cells }: Pick<PaintedLayer, "cells">): CellFeatures {
  return {
    type: "FeatureCollection",
    features: cells.flatMap((cell) => {
      const { h3, status, color } = cell;
      if (status === "non_residential") return [];
      const properties: CellProperties =
        color !== null ? { status: "banded", color } : { status: "insufficient_data", hatch: lacksDataWithIncidents(cell) ? "crossed" : "plain" };
      return [{ type: "Feature" as const, geometry: { type: "Polygon" as const, coordinates: [ringOf(h3)] }, properties }];
    }),
  };
}

/** How the visitor looks at a Layer: each Cell on its own, or joined in Zones (Zonas). */
export type LayerView = "cells" | "zones";

/** The outlines of the Zones. Their colours are those of their Cells, which stay under them. */
export const zoneFeatures = ({ zones }: Pick<GroundLayer, "zones">) => ({
  type: "FeatureCollection" as const,
  features: zones.map(({ outline }) => ({ type: "Feature" as const, geometry: { type: "Polygon" as const, coordinates: outline }, properties: {} })),
});

/** Below this size on screen, the line between two Cells would cover their colour. */
const MIN_SEPARATED_PX = 24;
/** What the whole world measures at zoom 0. */
const WORLD_PX = 512;

/** From which zoom on a Cell is wide enough for a line between it and the next. */
export function separatorZoom({ cells }: { cells: readonly { h3: string }[] }): number {
  const [cell] = cells;
  if (!cell) return 0;
  // In pixels of zoom 0, on the Mercator projection the map uses.
  const points = ringOf(cell.h3).map(([longitude, latitude]) => [
    (longitude / 360) * WORLD_PX,
    (Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360)) / (2 * Math.PI)) * WORLD_PX,
  ]);
  const [first, , , opposite] = points as [number[], number[], number[], number[]];
  // Between two opposite sides, the narrowest a hexagon gets.
  const across = Math.hypot(opposite[0]! - first[0]!, opposite[1]! - first[1]!) * (Math.sqrt(3) / 2);
  return Math.log2(MIN_SEPARATED_PX / across);
}
