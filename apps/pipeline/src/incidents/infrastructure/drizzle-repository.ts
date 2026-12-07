import { type Db, schema, sql } from "@habitat/db";
import type { CrimeType } from "@habitat/shared";
import type { IncidentStatus, LocationPrecision, ReviewReason, Vehicle } from "../domain/extraction.ts";
import type { Incident } from "../domain/incident.ts";
import type { IncidentRepository } from "../domain/ports.ts";

const { incidents, incidentPublications, publications, urbanAreas } = schema;

/** Only for rows with a location: the urban-area query joins on it, so none without one reach here. */
const toIncident = (row: typeof incidents.$inferSelect & { location: [number, number] }): Incident => ({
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
      return toIncident({ ...row!, location: row!.location! });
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
      return rows.flatMap(({ incident }) => (incident?.location ? [toIncident({ ...incident, location: incident.location })] : []));
    },

    async extracted() {
      const rows = await db
        .select({ incident: incidents, urls: sql<string[]>`array_agg(${publications.url} ORDER BY ${publications.url})` })
        .from(incidents)
        .innerJoin(incidentPublications, sql`${incidentPublications.incidentId} = ${incidents.id}`)
        .innerJoin(publications, sql`${publications.id} = ${incidentPublications.publicationId}`)
        .groupBy(incidents.id)
        .orderBy(incidents.occurredOn, incidents.locationText, incidents.id);
      // The stored values come from applyTaxonomyRules, which closes each one to its allowed set.
      return rows.map(({ incident: row, urls }) => ({
        id: row.id,
        crimeType: row.crimeType as CrimeType,
        occurredOn: row.occurredOn,
        occurredOnApproximate: row.occurredOnApproximate,
        locationText: row.locationText,
        localityHint: row.localityHint,
        neighborhood: row.neighborhood,
        locationPrecision: (row.locationPrecision ?? "none") as LocationPrecision,
        title: row.title ?? "",
        vehicle: row.vehicle as Vehicle | null,
        status: row.status as IncidentStatus,
        reviewReason: row.reviewReason as ReviewReason | null,
        // Only extracted Incidents are read here, and they are always stored with their provenance.
        provenance: row.provenance!,
        publicationUrls: urls,
      }));
    },

    async hasAny() {
      const rows = await db.select({ id: incidents.id }).from(incidents).limit(1);
      return rows.length > 0;
    },
  };
}
