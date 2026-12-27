import type { LayerSource, SecurityIndexParameters } from "@habitat/shared";
import type { z } from "zod";
import { type AreaPolygon, cellsTouching, type LayerGrid } from "../domain/grid.ts";
import type { LayerAreaRepository } from "../domain/ports.ts";

/** A Layer is computed over a loaded urban area's polygon. */
export class LayerAreaNotLoaded extends Error {}

/** Without the census there is no telling where nobody lives, and every Cell would pass for a residential one. */
export class CensusNotLoaded extends Error {}

/** An index is not configured right in its urban area, so its Layer is not computed. */
export class InvalidLayerParameters extends Error {}

/** What was computed does not match the schema that the web reads it with, so it is not written. */
export class InvalidLayerExport extends Error {}

/** The parameters of an index, if they are right. `index` names it in the error. */
export function checkedParameters<T>(schema: z.ZodType<T>, configured: T, index: string): T {
  const checked = schema.safeParse(configured);
  if (checked.success) return checked.data;
  const reasons = checked.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`).join("; ");
  throw new InvalidLayerParameters(`${index} is not configured right, so it was not computed. ${reasons}.`);
}

/**
 * The grid of an urban area, which any of its Layers is computed over: the Cells its polygon touches plus `placed`,
 * and which of them are non-residential, with fewer dwellings per km² than `minDwellingsPerKm2`. It comes with the
 * census to credit for that, and with the polygon.
 */
export const loadLayerGrid =
  (areas: LayerAreaRepository) =>
  async (
    urbanArea: string,
    { h3Resolution, minDwellingsPerKm2 }: Pick<SecurityIndexParameters, "h3Resolution" | "minDwellingsPerKm2">,
    placed: Iterable<string> = [],
  ): Promise<{ grid: LayerGrid; census: LayerSource; polygon: AreaPolygon }> => {
    const polygon = await areas.polygon(urbanArea);
    if (!polygon) throw new LayerAreaNotLoaded(`No urban area "${urbanArea}" is loaded, so its Layers cannot be computed. Load it with \`pipeline seed\`.`);
    // An Incident's own Cell touches the polygon too; adding it covers what the two geometry libraries round differently.
    const cells = new Set([...cellsTouching(polygon, h3Resolution), ...placed]);
    const census = await areas.dwellingDensity(urbanArea, cells);
    if (!census) {
      throw new CensusNotLoaded(`The census tracts of "${urbanArea}" are not loaded, so its Layers cannot be computed. Load them with \`pnpm -F @habitat/pipeline pipeline seed\`.`);
    }
    const nonResidential = new Set([...census.dwellingsPerKm2].filter(([, density]) => density < minDwellingsPerKm2).map(([cell]) => cell));
    return { grid: { cells, nonResidential }, census: census.source, polygon };
  };
