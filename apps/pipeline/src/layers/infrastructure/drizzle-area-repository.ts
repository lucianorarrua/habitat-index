import { type Db, schema, sql } from "@habitat/db";
import type { AreaPolygon } from "../domain/grid.ts";
import type { LayerAreaRepository } from "../domain/ports.ts";

const { urbanAreas } = schema;

export function drizzleLayerAreaRepository(db: Db): LayerAreaRepository {
  return {
    async polygon(slug) {
      const [row] = await db
        // 15 decimals: the stored coordinates, not rounded to the 9 that PostGIS writes by default.
        .select({ polygon: sql<{ coordinates: AreaPolygon }>`ST_AsGeoJSON(${urbanAreas.polygon}, 15)::json` })
        .from(urbanAreas)
        .where(sql`${urbanAreas.slug} = ${slug}`);
      return row?.polygon.coordinates;
    },
  };
}
