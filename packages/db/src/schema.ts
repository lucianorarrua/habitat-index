import { CRIME_TYPE_CODES } from "@habitat/shared";
import { sql } from "drizzle-orm";
import { check, customType, date, geometry, index, pgTable, text, uuid } from "drizzle-orm/pg-core";

/** SQL list of the taxonomy codes, derived from @habitat/shared so the CHECK never drifts from it by hand. */
const crimeTypeCodes = sql.raw(CRIME_TYPE_CODES.map((code) => `'${code}'`).join(", "));

/** WGS84 MultiPolygon stored as a PostGIS geometry; read and written as GeoJSON through SQL. */
const multiPolygon = customType<{ data: string; driverData: string }>({
  dataType: () => "geometry(MultiPolygon, 4326)",
});

export const urbanAreas = pgTable(
  "urban_area",
  {
    slug: text("slug").primaryKey(),
    name: text("name").notNull(),
    polygon: multiPolygon("polygon").notNull(),
  },
  (t) => [index("urban_area_polygon_idx").using("gist", t.polygon)],
);

export const incidents = pgTable(
  "incident",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    crimeType: text("crime_type").notNull(),
    occurredOn: date("occurred_on").notNull(),
    location: geometry("location", { type: "point", mode: "tuple", srid: 4326 }).notNull(),
  },
  (t) => [
    index("incident_location_idx").using("gist", t.location),
    // Changing the taxonomy codes changes this constraint: regenerate the migration with `pnpm -F @habitat/db generate`.
    check("incident_crime_type_check", sql`${t.crimeType} IN (${crimeTypeCodes})`),
  ],
);
