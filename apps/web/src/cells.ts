import type { SecurityCell, SecurityLayerExport } from "@habitat/shared";
import { latLngToCell } from "h3-js";

export const findCell = ({ cells }: SecurityLayerExport, h3: string): SecurityCell | undefined => cells.find((cell) => cell.h3 === h3);

/** The Cell (Celda) at a [longitude, latitude], whatever the map draws there; none outside the urban area. */
export const cellAt = (layer: SecurityLayerExport, [longitude, latitude]: [number, number]): SecurityCell | undefined =>
  findCell(layer, latLngToCell(latitude, longitude, layer.parameters.h3Resolution));
