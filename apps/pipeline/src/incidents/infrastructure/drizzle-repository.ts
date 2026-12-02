import { type Db, schema, sql } from "@habitat/db";
import type { CrimeType } from "@habitat/shared";
import type { Incident } from "../domain/incident.ts";
import type { IncidentRepository } from "../domain/ports.ts";

const { incidents, urbanAreas } = schema;

const toIncident = (row: typeof incidents.$inferSelect): Incident => ({
  id: row.id,
  // The column's CHECK constraint limits it to the taxonomy codes; the export validates it again.
  crimeType: row.crimeType as CrimeType,
  occurredOn: row.occurredOn,
  coordinates: { longitude: row.location[0], latitude: row.location[1] },
});

export function drizzleIncidentRepository(db: Db): IncidentRepository {
  return {
    async record({ crimeType, occurredOn, coordinates }) {
      const [row] = await db
        .insert(incidents)
        .values({ crimeType, occurredOn, location: [coordinates.longitude, coordinates.latitude] })
        .returning();
      return toIncident(row!);
    },

    async withinUrbanArea(slug) {
      // Starts from the urban area so that an unknown slug (no rows) differs from a loaded urban
      // area without Incidents (one row whose joined Incident is null).
      const rows = await db
        .select({ incident: incidents })
        .from(urbanAreas)
        .leftJoin(incidents, sql`ST_Contains(${urbanAreas.polygon}, ${incidents.location})`)
        .where(sql`${urbanAreas.slug} = ${slug}`)
        .orderBy(incidents.occurredOn, incidents.id);
      if (rows.length === 0) return undefined;
      return rows.flatMap(({ incident }) => (incident ? [toIncident(incident)] : []));
    },

    async hasAny() {
      const rows = await db.select({ id: incidents.id }).from(incidents).limit(1);
      return rows.length > 0;
    },
  };
}
