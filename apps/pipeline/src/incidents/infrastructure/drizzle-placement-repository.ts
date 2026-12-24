import { type Db, schema, sql } from "@habitat/db";
import type { CrimeType, Point } from "@habitat/shared";
import type { DismissalReason, IncidentStatus, LocationPrecision, ReviewReason, Vehicle } from "../domain/extraction.ts";
import { asPossibleDuplicate, type DedupIncident, type Placement } from "../domain/placement.ts";
import type { PlacementRepository, ReviewRepository } from "../domain/ports.ts";
import { extractedWhere } from "./drizzle-repository.ts";

const { incidents, incidentPublications, publications, urbanAreas } = schema;

type Row = typeof incidents.$inferSelect;

const pointOf = (location: [number, number] | null): Point | null =>
  location ? { longitude: location[0], latitude: location[1] } : null;

/** The stored values come from the domain's rules, and the columns' CHECK constraints keep them in their sets. */
export const toDedupIncident = (row: Row): DedupIncident => ({
  id: row.id,
  crimeType: row.crimeType as CrimeType,
  occurredOn: row.occurredOn,
  occurredOnApproximate: row.occurredOnApproximate,
  locationText: row.locationText,
  neighborhood: row.neighborhood,
  localityHint: row.localityHint,
  vehicle: row.vehicle as Vehicle | null,
  title: row.title,
  location: pointOf(row.location),
  geocodedPrecision: row.geocodedPrecision as LocationPrecision | null,
  urbanArea: row.urbanAreaSlug,
  geocoder: row.provenance?.geocoder ?? null,
  status: row.status as IncidentStatus,
  reviewReason: row.reviewReason as ReviewReason | null,
  dismissalReason: row.dismissalReason as DismissalReason | null,
  possibleDuplicateOf: row.possibleDuplicateOf,
});

const tuple = (point: Point | null): [number, number] | null => (point ? [point.longitude, point.latitude] : null);

/** The provenance with the geocoder that placed the Incident, or unchanged when none did. */
const withGeocoder = (geocoder: string | null) =>
  geocoder ? sql`${incidents.provenance} || ${JSON.stringify({ geocoder })}::jsonb` : incidents.provenance;

const placementColumns = (placement: Placement) => ({
  location: tuple(placement.location),
  geocodedPrecision: placement.geocodedPrecision,
  urbanAreaSlug: placement.urbanArea,
  status: placement.status,
  reviewReason: placement.reviewReason,
  dismissalReason: placement.dismissalReason,
});

/** Leaves out the Incidents that share a Publication with `id`: one Publication never reports the same Incident twice. */
const sharesNoPublicationWith = (id: string) => sql`NOT EXISTS (
  SELECT 1 FROM ${incidentPublications} mine JOIN ${incidentPublications} theirs USING (publication_id)
  WHERE mine.incident_id = ${id} AND theirs.incident_id = ${incidents.id}
)`;

/** In the order they were reported, so a follow-up is compared after the report it follows. */
const ORDER = sql`(
  SELECT min(coalesce(${publications.publishedAt}, ${publications.fetchedAt}))
  FROM ${incidentPublications} JOIN ${publications} ON ${publications.id} = ${incidentPublications.publicationId}
  WHERE ${incidentPublications.incidentId} = ${incidents.id}
), ${incidents.id}`;

export function drizzlePlacementRepository(db: Db): PlacementRepository & ReviewRepository {
  return {
    async ungeocoded(limit) {
      // Never tried first, then the ones deferred longest ago: deferred Incidents never hold back new ones.
      const rows = await db
        .select()
        .from(incidents)
        .where(sql`${incidents.geocodedAt} IS NULL`)
        .orderBy(sql`${incidents.geocodeAttemptedAt} ASC NULLS FIRST, ${ORDER}`)
        .limit(limit);
      return rows.map((row) => ({
        ...toDedupIncident(row),
        query: {
          locationText: row.locationText,
          neighborhood: row.neighborhood,
          locality: row.localityHint,
          precision: (row.locationPrecision ?? "none") as LocationPrecision,
        },
      }));
    },

    async urbanAreaAt({ longitude, latitude }) {
      const [row] = await db
        .select({ slug: urbanAreas.slug })
        .from(urbanAreas)
        .where(sql`ST_Contains(${urbanAreas.polygon}, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))`)
        .orderBy(urbanAreas.slug)
        .limit(1);
      return row?.slug ?? null;
    },

    async place(id, placement, geocoder) {
      await db
        .update(incidents)
        .set({
          ...placementColumns(placement),
          provenance: withGeocoder(geocoder),
          geocodeAttemptedAt: sql`now()`,
          geocodedAt: sql`now()`,
        })
        .where(sql`${incidents.id} = ${id}`);
    },

    async deferGeocoding(id) {
      await db.update(incidents).set({ geocodeAttemptedAt: sql`now()` }).where(sql`${incidents.id} = ${id}`);
    },

    async undeduplicated(limit) {
      const rows = await db
        .select()
        .from(incidents)
        .where(sql`${incidents.geocodedAt} IS NOT NULL AND ${incidents.deduplicatedAt} IS NULL`)
        .orderBy(ORDER)
        .limit(limit);
      return rows.map(toDedupIncident);
    },

    async candidates(incident, radiusMeters, windowDays) {
      if (!incident.location) return [];
      const point = sql`ST_SetSRID(ST_MakePoint(${incident.location.longitude}, ${incident.location.latitude}), 4326)::geography`;
      const distance = sql<number>`ST_Distance(${incidents.location}::geography, ${point})`;
      const rows = await db
        .select({ row: incidents, distanceMeters: distance })
        .from(incidents)
        .where(
          sql`${incidents.id} <> ${incident.id}
            AND ${incidents.deduplicatedAt} IS NOT NULL
            AND ${incidents.crimeType} = ${incident.crimeType}
            AND ${incidents.location} IS NOT NULL
            AND ${incidents.occurredOn} BETWEEN ${incident.occurredOn}::date - ${windowDays}::int AND ${incident.occurredOn}::date + ${windowDays}::int
            AND ST_DWithin(${incidents.location}::geography, ${point}, ${radiusMeters})
            AND ${sharesNoPublicationWith(incident.id)}`,
        )
        .orderBy(distance, incidents.id);
      return rows.map(({ row, distanceMeters }) => ({ incident: toDedupIncident(row), distanceMeters: Number(distanceMeters) }));
    },

    async placedCandidates(incident, types, windowDays) {
      if (!incident.location) return [];
      const distance = sql<number>`ST_Distance(${incidents.location}::geography, ST_SetSRID(ST_MakePoint(${incident.location.longitude}, ${incident.location.latitude}), 4326)::geography)`;
      const rows = await db
        .select({ row: incidents, distanceMeters: distance })
        .from(incidents)
        .where(
          sql`${incidents.id} <> ${incident.id}
            AND ${incidents.deduplicatedAt} IS NOT NULL
            AND ${incidents.status} = 'confirmed'
            AND ${incidents.crimeType} IN ${types}
            AND ${incidents.location} IS NOT NULL
            AND ${incidents.occurredOn} BETWEEN ${incident.occurredOn}::date - ${windowDays}::int AND ${incident.occurredOn}::date + ${windowDays}::int
            AND ${sharesNoPublicationWith(incident.id)}`,
        )
        .orderBy(distance, incidents.id);
      return rows.map(({ row, distanceMeters }) => ({ incident: toDedupIncident(row), distanceMeters: Number(distanceMeters) }));
    },

    async unlocatedCandidates(incident, windowDays) {
      const rows = await db
        .select()
        .from(incidents)
        .where(
          sql`${incidents.id} <> ${incident.id}
            AND ${incidents.deduplicatedAt} IS NOT NULL
            AND ${incidents.status} = 'pending_review'
            AND ${incidents.location} IS NULL
            AND ${incidents.reviewReason} IS DISTINCT FROM 'possible_duplicate'
            AND ${incidents.possibleDuplicateOf} IS NULL
            AND ${incidents.crimeType} = ${incident.crimeType}
            AND ${incidents.occurredOn} BETWEEN ${incident.occurredOn}::date - ${windowDays}::int AND ${incident.occurredOn}::date + ${windowDays}::int
            AND ${sharesNoPublicationWith(incident.id)}`,
        )
        .orderBy(sql`abs(${incidents.occurredOn} - ${incident.occurredOn}::date)`, ORDER);
      return rows.map(toDedupIncident);
    },

    async merge(incomingId, targetId, merged) {
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`INSERT INTO ${incidentPublications} (incident_id, publication_id)
            SELECT ${targetId}, publication_id FROM ${incidentPublications} WHERE incident_id = ${incomingId}
            ON CONFLICT DO NOTHING`,
        );
        await tx.delete(incidents).where(sql`${incidents.id} = ${incomingId}`);
        await tx
          .update(incidents)
          .set({
            status: merged.status,
            reviewReason: merged.reviewReason,
            dismissalReason: merged.dismissalReason,
            crimeType: merged.crimeType,
            title: merged.title,
            occurredOn: merged.occurredOn,
            occurredOnApproximate: merged.occurredOnApproximate,
            locationText: merged.locationText,
            neighborhood: merged.neighborhood,
            localityHint: merged.localityHint,
            vehicle: merged.vehicle,
            location: tuple(merged.location),
            geocodedPrecision: merged.geocodedPrecision,
            urbanAreaSlug: merged.urbanArea,
            provenance: withGeocoder(merged.geocoder),
            ...(merged.status === "pending_review" ? {} : { possibleDuplicateOf: null }),
          })
          .where(sql`${incidents.id} = ${targetId}`);
      });
    },

    async markPossibleDuplicates(a, b) {
      await db.transaction(async (tx) => {
        for (const [self, other] of [
          [a, b],
          [b, a],
        ] as const) {
          await tx
            .update(incidents)
            .set({ ...asPossibleDuplicate(self), possibleDuplicateOf: other.id, deduplicatedAt: sql`now()` })
            .where(sql`${incidents.id} = ${self.id}`);
        }
      });
    },

    async markDeduplicated(id) {
      await db.update(incidents).set({ deduplicatedAt: sql`now()` }).where(sql`${incidents.id} = ${id}`);
    },

    pending: () => extractedWhere(db, sql`${incidents.status} = 'pending_review'`),

    async find(id) {
      const [row] = await db.select().from(incidents).where(sql`${incidents.id} = ${id}`);
      return row ? toDedupIncident(row) : undefined;
    },

    async settle(id, { status, reviewReason, dismissalReason }) {
      await db
        .update(incidents)
        .set({
          status,
          reviewReason,
          dismissalReason,
          ...(status === "pending_review" ? {} : { possibleDuplicateOf: null }),
        })
        .where(sql`${incidents.id} = ${id}`);
    },

    async forgetPossibleDuplicate(id) {
      await db.update(incidents).set({ possibleDuplicateOf: null }).where(sql`${incidents.id} = ${id}`);
    },

    async relocate(id, placement, geocoder) {
      await db
        .update(incidents)
        .set({ ...placementColumns(placement), provenance: withGeocoder(geocoder), geocodedAt: sql`now()`, deduplicatedAt: null })
        .where(sql`${incidents.id} = ${id}`);
    },
  };
}
