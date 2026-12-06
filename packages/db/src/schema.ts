import { CRIME_TYPE_CODES } from "@habitat/shared";
import { sql } from "drizzle-orm";
import { check, customType, date, geometry, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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

/** Origin of Publications the platform monitors (Fuente). */
export const sources = pgTable("source", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
});

/** A Source's channel (RSS, sitemap or ID walk), identified by its URL, with its own scan mark. */
export const feeds = pgTable("feed", {
  url: text("url").primaryKey(),
  sourceSlug: text("source_slug")
    .notNull()
    .references(() => sources.slug, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  schedule: text("schedule").notNull(),
  /** The kind's own settings (sections, start ID...), as configured. */
  options: jsonb("options").$type<Record<string, unknown>>().notNull(),
  /** Up to where the feed was scanned: a timestamp or an ID, as its reader defines it. */
  scannedUntil: text("scanned_until"),
});

/** An item emitted by a Source (Publicación), stored raw as it was fetched. */
export const publications = pgTable(
  "publication",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Normalized canonical URL: the Publication's key. */
    url: text("url").notNull().unique(),
    /** Normalized URL under which the feed listed it, so a rescan recognizes it without fetching. */
    discoveredUrl: text("discovered_url").notNull(),
    sourceSlug: text("source_slug")
      .notNull()
      .references(() => sources.slug),
    title: text("title"),
    publishedAt: timestamp("published_at", { withTimezone: true, mode: "string" }),
    content: text("content").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (t) => [index("publication_discovered_url_idx").on(t.discoveredUrl)],
);
