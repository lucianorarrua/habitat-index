import { type Point, URBAN_AREA_EXPORT_SCHEMA_VERSION, type UrbanAreaExport, urbanAreaExportSchema } from "@habitat/shared";
import type { Census } from "../domain/census.ts";
import type { UrbanArea } from "../domain/urban-area.ts";
import type { CensusRepository, UrbanAreaExportTarget, UrbanAreaRepository } from "../domain/ports.ts";

/** Loads or replaces an urban area's polygon and its source. */
export const loadUrbanArea = (repo: UrbanAreaRepository) => (urbanArea: UrbanArea) => repo.save(urbanArea);

/** Loads or replaces the census tracts of a loaded urban area and their source. */
export const loadCensus = (repo: CensusRepository) => (slug: string, census: Census) => repo.save(slug, census);

/** The census tracts loaded for an urban area, or `undefined` when none are. */
export const findCensus = (repo: CensusRepository) => (slug: string) => repo.find(slug);

/** A point belongs to the urban area when it falls inside its polygon; an unknown urban area contains nothing. */
export const isWithinUrbanArea = (repo: UrbanAreaRepository) => (slug: string, point: Point) =>
  repo.contains(slug, point);

export class InvalidUrbanAreaExport extends Error {}

/** Exporting an urban area that is not loaded is an error, not an empty file. */
export class UrbanAreaNotFound extends Error {}

/**
 * Exports an urban area's name and source, which the web credits on the map, to its static file. The
 * content is validated against the shared schema before writing: if it does not comply (for instance, an
 * urban area loaded before its source was recorded), or the urban area is not loaded, it fails without
 * touching the target.
 */
export const exportUrbanArea =
  (repo: UrbanAreaRepository, target: UrbanAreaExportTarget) =>
  async (slug: string): Promise<UrbanAreaExport> => {
    const urbanArea = await repo.find(slug);
    if (!urbanArea) throw new UrbanAreaNotFound(`No urban area "${slug}" is loaded; nothing was exported.`);
    if (!urbanArea.source) {
      throw new InvalidUrbanAreaExport(
        `The urban area "${slug}" has no source, as it was loaded before sources were recorded; run \`pipeline seed\` to load it again, then export. Nothing was exported.`,
      );
    }
    const result = urbanAreaExportSchema.safeParse({
      version: URBAN_AREA_EXPORT_SCHEMA_VERSION,
      slug: urbanArea.slug,
      name: urbanArea.name,
      generatedAt: new Date().toISOString(),
      source: urbanArea.source,
    });
    if (!result.success) {
      throw new InvalidUrbanAreaExport(`The urban area export of ${slug} does not match the schema: ${result.error.message}`);
    }
    await target.writeUrbanArea(slug, result.data);
    return result.data;
  };
