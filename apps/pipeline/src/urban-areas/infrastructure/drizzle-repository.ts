import { type Db, schema, sql } from "@habitat/db";
import type { UrbanAreaRepository } from "../domain/ports.ts";

const { urbanAreas } = schema;

export function drizzleUrbanAreaRepository(db: Db): UrbanAreaRepository {
  return {
    async save({ slug, name, polygon, source }) {
      const geometry = sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(polygon)}), 4326)`;
      const values = {
        name,
        polygon: geometry as unknown as string,
        sourceName: source.name,
        sourceAttribution: source.attribution,
        sourceVersion: source.version,
      };
      await db
        .insert(urbanAreas)
        .values({ slug, ...values })
        .onConflictDoUpdate({ target: urbanAreas.slug, set: values });
    },

    async contains(slug, { longitude, latitude }) {
      const rows = await db
        .select({ slug: urbanAreas.slug })
        .from(urbanAreas)
        .where(
          sql`${urbanAreas.slug} = ${slug}
            AND ST_Contains(${urbanAreas.polygon}, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))`,
        );
      return rows.length > 0;
    },

    async find(slug) {
      const [row] = await db
        .select({
          slug: urbanAreas.slug,
          name: urbanAreas.name,
          sourceName: urbanAreas.sourceName,
          sourceAttribution: urbanAreas.sourceAttribution,
          sourceVersion: urbanAreas.sourceVersion,
        })
        .from(urbanAreas)
        .where(sql`${urbanAreas.slug} = ${slug}`);
      if (!row) return undefined;
      const { sourceName, sourceAttribution, sourceVersion } = row;
      const source =
        sourceName !== null && sourceAttribution !== null && sourceVersion !== null
          ? { name: sourceName, attribution: sourceAttribution, version: sourceVersion }
          : null;
      return { slug: row.slug, name: row.name, source };
    },
  };
}
