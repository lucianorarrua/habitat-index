import { type Db, schema, sql } from "@habitat/db";
import { CENSUS_SOURCE } from "@habitat/shared";
import { cellToBoundary } from "h3-js";
import type { AreaPolygon } from "../domain/grid.ts";
import type { LayerAreaRepository } from "../domain/ports.ts";

const { censusSources, censusTracts, urbanAreas } = schema;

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

    async dwellingDensity(slug, cells) {
      const [source] = await db
        .select({ name: censusSources.name, attribution: censusSources.attribution, version: censusSources.version })
        .from(censusSources)
        .where(sql`${censusSources.urbanAreaSlug} = ${slug} AND EXISTS (SELECT FROM ${censusTracts} WHERE ${censusTracts.urbanAreaSlug} = ${slug})`);
      if (!source) return undefined;

      const shapes = [...cells].map((h3) => ({ h3, boundary: { type: "Polygon", coordinates: [cellToBoundary(h3, true)] } }));
      const rows = await db.execute<{ h3: string; density: number }>(sql`
        WITH cell AS MATERIALIZED (
          SELECT shape.h3, ST_Intersection(ST_SetSRID(ST_GeomFromGeoJSON(shape.boundary), 4326), area.polygon) AS inside
          FROM jsonb_to_recordset(${JSON.stringify(shapes)}::text::jsonb) AS shape (h3 text, boundary jsonb)
          JOIN ${urbanAreas} area ON area.slug = ${slug}
        )
        SELECT cell.h3, (coalesce(lived.dwellings, 0) / (ST_Area(cell.inside::geography) / 1e6))::float8 AS density
        FROM cell
        CROSS JOIN LATERAL (
          SELECT sum(tract.dwellings * ST_Area(ST_Intersection(tract.boundary, cell.inside)::geography) / ST_Area(tract.boundary::geography)) AS dwellings
          FROM ${censusTracts} tract
          WHERE tract.urban_area_slug = ${slug} AND ST_Intersects(tract.boundary, cell.inside)
        ) lived
        WHERE ST_Area(cell.inside::geography) > 0`);
      return { source: { id: CENSUS_SOURCE.id, ...source }, dwellingsPerKm2: new Map(rows.map(({ h3, density }) => [h3, density])) };
    },
  };
}
