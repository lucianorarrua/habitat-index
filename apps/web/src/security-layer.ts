import { bandCount, dayOf, type SecurityLayerExport, securityLayerExportSchema } from "@habitat/shared";
import { cellToBoundary, isValidCell } from "h3-js";
import { bandColor } from "./bands.ts";
import { formatDay } from "./dates.ts";

/** What a visitor reads while the Layer is on its way. */
export const LAYER_LOADING_MESSAGE = "Cargando el índice…";
/** What a visitor reads when the Layer cannot be loaded; the detail goes to the console. */
export const LAYER_LOAD_ERROR_MESSAGE = "No pudimos cargar el índice.";

/**
 * What a visitor reads when the Layer was not exported together with the Incidents, as when only the Incidents could
 * be updated: every export gives both files the same instant. Nothing while there are no Incidents to compare it with.
 */
export const layerMismatchMessage = ({ generatedAt }: SecurityLayerExport, incidentsGeneratedAt: string | undefined): string | undefined =>
  incidentsGeneratedAt === undefined || incidentsGeneratedAt === generatedAt
    ? undefined
    : `El índice no se actualizó junto con los hechos: usa datos al ${formatDay(dayOf(generatedAt))}.`;

/**
 * Reads an urban area's static security Layer (Capa del Índice de seguridad) and validates it against the shared
 * schema, and that its Cells exist. Any failure throws an error whose message is `LAYER_LOAD_ERROR_MESSAGE`, with
 * the detail as its `cause`.
 */
export async function loadSecurityLayer(urbanArea: string): Promise<SecurityLayerExport> {
  try {
    const path = `/data/${urbanArea}/security-layer.json`;
    const response = await fetch(path);
    if (!response.ok) throw new Error(`GET ${path} answered ${response.status}`);
    const layer = securityLayerExportSchema.parse(await response.json());
    const unknown = layer.cells.find(({ h3 }) => !isValidCell(h3));
    if (unknown) throw new Error(`${path} names ${unknown.h3}, which is not an H3 cell`);
    return layer;
  } catch (cause) {
    throw new Error(LAYER_LOAD_ERROR_MESSAGE, { cause });
  }
}

/** Only a Cell with a Band has a colour; the one with insufficient data is hatched. */
export type CellProperties = { status: "banded"; color: string } | { status: "insufficient_data" };
export type CellFeatures = {
  type: "FeatureCollection";
  features: { type: "Feature"; geometry: { type: "Polygon"; coordinates: [number, number][][] }; properties: CellProperties }[];
};

/** The outline of a Cell, closed. */
export const ringOf = (h3: string) => cellToBoundary(h3, true) as [number, number][];

/** The Cells as the map draws them. A non-residential one is not there: it looks like the base map, with no mark at all. */
export function cellFeatures({ cells, parameters, ...rest }: SecurityLayerExport): CellFeatures {
  const bands = bandCount(parameters.bandScale);
  return {
    type: "FeatureCollection",
    features: cells.flatMap((cell) => {
      // PROTOTYPE (#45): painted in blue on demand.
      const paints = (rest as { paintsNonResidential?: boolean }).paintsNonResidential;
      if (cell.status === "non_residential" && paints) return [{ type: "Feature" as const, geometry: { type: "Polygon" as const, coordinates: [ringOf(cell.h3)] }, properties: { status: "banded" as const, color: "#4a7fd0" } }];
      if (cell.status === "non_residential") return [];
      const properties: CellProperties = cell.status === "banded" ? { status: cell.status, color: bandColor(cell.band, bands) } : { status: cell.status };
      return [{ type: "Feature" as const, geometry: { type: "Polygon" as const, coordinates: [ringOf(cell.h3)] }, properties }];
    }),
  };
}

/** How the visitor looks at the Layer: each Cell on its own, or joined in Zones (Zonas). */
export type LayerView = "cells" | "zones";

/** The outlines of the Zones. Their colours are those of their Cells, which stay under them. */
export const zoneFeatures = ({ zones }: SecurityLayerExport) => ({
  type: "FeatureCollection" as const,
  features: zones.map(({ outline }) => ({ type: "Feature" as const, geometry: { type: "Polygon" as const, coordinates: outline }, properties: {} })),
});

/** Below this size on screen, the line between two Cells would cover their colour. */
const MIN_SEPARATED_PX = 24;
/** What the whole world measures at zoom 0. */
const WORLD_PX = 512;

/** From which zoom on a Cell is wide enough for a line between it and the next. */
export function separatorZoom({ cells }: SecurityLayerExport): number {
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
