import { type Db, schema, sql } from "@habitat/db";
import type { UrbanAreaRepository } from "../domain/ports.ts";

const { urbanAreas } = schema;

export function drizzleUrbanAreaRepository(db: Db): UrbanAreaRepository {
  return {
    async save({ slug, name, polygon }) {
      const geometry = sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(polygon)}), 4326)`;
      await db
        .insert(urbanAreas)
        .values({ slug, name, polygon: geometry as unknown as string })
        .onConflictDoUpdate({ target: urbanAreas.slug, set: { name, polygon: geometry as unknown as string } });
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
  };
}
