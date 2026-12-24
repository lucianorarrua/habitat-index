import { type Db, schema, sql } from "@habitat/db";
import type { MultiPolygon } from "../domain/urban-area.ts";
import type { CensusRepository } from "../domain/ports.ts";

const { censusSources, censusTracts } = schema;

export function drizzleCensusRepository(db: Db): CensusRepository {
  return {
    async save(slug, { source, tracts }) {
      await db.transaction(async (tx) => {
        // The source goes first: its row makes two loads at once take turns.
        await tx
          .insert(censusSources)
          .values({ urbanAreaSlug: slug, ...source })
          .onConflictDoUpdate({ target: censusSources.urbanAreaSlug, set: source });
        await tx.delete(censusTracts).where(sql`${censusTracts.urbanAreaSlug} = ${slug}`);
        if (tracts.length === 0) return;
        await tx.insert(censusTracts).values(
          tracts.map(({ code, dwellings, geometry }) => ({
            urbanAreaSlug: slug,
            code,
            dwellings,
            boundary: sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}), 4326)` as unknown as string,
          })),
        );
      });
    },

    async find(slug) {
      const [source] = await db
        .select({
          name: censusSources.name,
          attribution: censusSources.attribution,
          version: censusSources.version,
          sha256: censusSources.sha256,
        })
        .from(censusSources)
        .where(sql`${censusSources.urbanAreaSlug} = ${slug}`);
      if (!source) return undefined;
      const tracts = await db
        .select({
          code: censusTracts.code,
          dwellings: censusTracts.dwellings,
          geometry: sql<MultiPolygon>`ST_AsGeoJSON(${censusTracts.boundary})::json`,
        })
        .from(censusTracts)
        .where(sql`${censusTracts.urbanAreaSlug} = ${slug}`)
        .orderBy(censusTracts.code);
      return { source, tracts };
    },
  };
}
