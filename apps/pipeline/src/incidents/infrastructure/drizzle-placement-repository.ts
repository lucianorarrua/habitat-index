import { type Db, schema, sql } from "@habitat/db";
import type { CrimeType, Point } from "@habitat/shared";
import type { DismissalReason, IncidentStatus, LocationPrecision, ReviewReason, Vehicle } from "../domain/extraction.ts";
import { asPossibleDuplicate, type DedupIncident, excerptOf, hasUnknownDate, type Placement } from "../domain/placement.ts";
import type { PlacementRepository, ReprocessRepository, ReviewRepository } from "../domain/ports.ts";
import { extractedWhere } from "./drizzle-repository.ts";
import { articleText } from "./html-text.ts";

const { distinctIncidents, incidents, incidentPublications, publications, urbanAreas } = schema;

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
  locationPrecision: (row.locationPrecision ?? "none") as LocationPrecision,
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

const geography = ({ longitude, latitude }: Point) => sql`ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography`;

/** How far each Incident lies from the point, in meters: null for one with no place. */
const distanceTo = (point: Point) => sql<number | null>`ST_Distance(${incidents.location}::geography, ${geography(point)})`;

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

/** Leaves out the Incidents a reviewer told apart from `id`. */
const isNotToldApartFrom = (id: string) => sql`NOT EXISTS (
  SELECT 1 FROM ${distinctIncidents} WHERE incident_id = least(${id}::uuid, ${incidents.id}) AND other_id = greatest(${id}::uuid, ${incidents.id})
)`;

const sharesNoteWith = (id: string) => sql`EXISTS (
  SELECT 1 FROM ${incidentPublications} mine JOIN ${incidentPublications} theirs USING (publication_id)
  WHERE mine.incident_id = ${id} AND theirs.incident_id = ${incidents.id}
)`;

/** Leaves out those too, and the ones that share a Publication with it: only `candidatesOfOneNote` compares them. */
const isComparableWith = (id: string) => sql`${isNotToldApartFrom(id)} AND NOT ${sharesNoteWith(id)}`;

/** In the order they were reported, so a follow-up is compared after the report it follows. */
const ORDER = sql`(
  SELECT min(coalesce(${publications.publishedAt}, ${publications.fetchedAt}))
  FROM ${incidentPublications} JOIN ${publications} ON ${publications.id} = ${incidentPublications.publicationId}
  WHERE ${incidentPublications.incidentId} = ${incidents.id}
), ${incidents.id}`;

const queryOf = (row: Row) => ({
  locationText: row.locationText,
  neighborhood: row.neighborhood,
  locality: row.localityHint,
  precision: (row.locationPrecision ?? "none") as LocationPrecision,
});

/** Undoes a rehearsed transaction, carrying what it found out. */
class Undo extends Error {
  readonly result: unknown;

  constructor(result: unknown) {
    super("Rehearsal undone.");
    this.result = result;
  }
}

export function drizzlePlacementRepository(db: Db): PlacementRepository & ReviewRepository & ReprocessRepository {
  /** The compared, confirmed Incidents with a place that `isComparable` leaves, nearest to `incident` first. */
  async function placedNear(incident: DedupIncident, types: CrimeType[], windowDays: number, isComparable: ReturnType<typeof isComparableWith>) {
    if (!incident.location) return [];
    const distance = distanceTo(incident.location);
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
          AND ${isComparable}`,
      )
      .orderBy(distance, incidents.id);
    return rows.map(({ row, distanceMeters }) => ({ incident: toDedupIncident(row), distanceMeters: Number(distanceMeters) }));
  }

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
        query: queryOf(row),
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
      const distance = distanceTo(incident.location);
      const rows = await db
        .select({ row: incidents, distanceMeters: distance })
        .from(incidents)
        .where(
          sql`${incidents.id} <> ${incident.id}
            AND ${incidents.deduplicatedAt} IS NOT NULL
            AND ${incidents.crimeType} = ${incident.crimeType}
            AND ${incidents.location} IS NOT NULL
            AND ${incidents.occurredOn} BETWEEN ${incident.occurredOn}::date - ${windowDays}::int AND ${incident.occurredOn}::date + ${windowDays}::int
            AND ST_DWithin(${incidents.location}::geography, ${geography(incident.location)}, ${radiusMeters})
            AND ${isComparableWith(incident.id)}`,
        )
        .orderBy(distance, incidents.id);
      return rows.map(({ row, distanceMeters }) => ({ incident: toDedupIncident(row), distanceMeters: Number(distanceMeters) }));
    },

    placedCandidates: (incident, types, windowDays) => placedNear(incident, types, windowDays, isComparableWith(incident.id)),

    candidatesOfOneNote: (incident, types, windowDays) =>
      placedNear(incident, types, windowDays, sql`${isNotToldApartFrom(incident.id)} AND ${sharesNoteWith(incident.id)}`),

    async unlocatedCandidates(incident, types, windowDays) {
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
            AND ${incidents.crimeType} IN ${types}
            AND ${incidents.occurredOn} BETWEEN ${incident.occurredOn}::date - ${windowDays}::int AND ${incident.occurredOn}::date + ${windowDays}::int
            AND ${isComparableWith(incident.id)}`,
        )
        .orderBy(sql`abs(${incidents.occurredOn} - ${incident.occurredOn}::date)`, ORDER);
      return rows.map(toDedupIncident);
    },

    async locatedCandidates(incident, types, windowDays) {
      const rows = await db
        .select()
        .from(incidents)
        .where(
          sql`${incidents.id} <> ${incident.id}
            AND ${incidents.deduplicatedAt} IS NOT NULL
            AND ${incidents.status} <> 'dismissed'
            AND ${incidents.location} IS NOT NULL
            AND ${incidents.crimeType} IN ${types}
            AND ${incidents.occurredOn} BETWEEN ${incident.occurredOn}::date - ${windowDays}::int AND ${incident.occurredOn}::date + ${windowDays}::int
            AND ${isComparableWith(incident.id)}`,
        )
        .orderBy(sql`abs(${incidents.occurredOn} - ${incident.occurredOn}::date)`, ORDER);
      return rows.map(toDedupIncident);
    },

    async recallCandidates(incident, undatedPastDays) {
      const distance = incident.location ? distanceTo(incident.location) : sql<null>`NULL::float8`;
      const isUndated = sql`(${incidents.reviewReason} IS NOT DISTINCT FROM 'unknown_date')`;
      // Two unknown dates may be any one day; a known one must come long enough before the note that recalls the other.
      const mayCoincide = hasUnknownDate(incident)
        ? sql`(${isUndated} OR ${incidents.occurredOn} <= ${incident.occurredOn}::date - ${undatedPastDays}::int)`
        : sql`(${isUndated} AND ${incidents.occurredOn} >= ${incident.occurredOn}::date + ${undatedPastDays}::int)`;
      const rows = await db
        .select({ row: incidents, distanceMeters: distance })
        .from(incidents)
        .where(
          sql`${incidents.id} <> ${incident.id}
            AND ${incidents.deduplicatedAt} IS NOT NULL
            AND ${incidents.status} <> 'dismissed'
            AND ${incidents.crimeType} = ${incident.crimeType}
            AND ${mayCoincide}
            AND NOT (${isUndated} AND ${incidents.possibleDuplicateOf} IS NOT NULL)
            AND ${isComparableWith(incident.id)}`,
        )
        .orderBy(sql`${distance} ASC NULLS LAST, abs(${incidents.occurredOn} - ${incident.occurredOn}::date), ${ORDER}`);
      return rows.map(({ row, distanceMeters }) => ({ incident: toDedupIncident(row), distanceMeters: distanceMeters === null ? null : Number(distanceMeters) }));
    },

    async merge(incomingId, targetId, merged, { waiting = false } = {}) {
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`INSERT INTO ${distinctIncidents} (incident_id, other_id)
            SELECT least(other, ${targetId}::uuid), greatest(other, ${targetId}::uuid)
            FROM (
              SELECT CASE WHEN incident_id = ${incomingId} THEN other_id ELSE incident_id END AS other
              FROM ${distinctIncidents} WHERE ${incomingId} IN (incident_id, other_id)
            ) pairs
            WHERE other <> ${targetId}::uuid
            ON CONFLICT DO NOTHING`,
        );
        const [incoming] = await tx.select({ reviewedAt: incidents.reviewedAt }).from(incidents).where(sql`${incidents.id} = ${incomingId}`);
        await tx.execute(
          sql`INSERT INTO ${incidentPublications} (incident_id, publication_id)
            SELECT ${targetId}, publication_id FROM ${incidentPublications} WHERE incident_id = ${incomingId}
            ON CONFLICT DO NOTHING`,
        );
        // Before deleting it, which would clear the pointer.
        await tx
          .update(incidents)
          .set({ possibleDuplicateOf: targetId })
          .where(sql`${incidents.id} = ${merged.possibleDuplicateOf} AND ${incidents.possibleDuplicateOf} = ${incomingId}`);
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
            locationPrecision: merged.locationPrecision,
            reviewedAt: sql`coalesce(${incidents.reviewedAt}, ${incoming?.reviewedAt ?? null}::timestamptz)`,
            vehicle: merged.vehicle,
            location: tuple(merged.location),
            geocodedPrecision: merged.geocodedPrecision,
            urbanAreaSlug: merged.urbanArea,
            provenance: withGeocoder(merged.geocoder),
            possibleDuplicateOf: merged.possibleDuplicateOf,
            ...(waiting ? { deduplicatedAt: null } : {}),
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

    async noteExcerpt(id, otherId) {
      const isShared = sql`EXISTS (
        SELECT 1 FROM ${incidentPublications} theirs WHERE theirs.incident_id = ${otherId} AND theirs.publication_id = ${publications.id}
      )`;
      const [note] = await db
        .select({ title: publications.title, content: publications.content })
        .from(incidentPublications)
        .innerJoin(publications, sql`${publications.id} = ${incidentPublications.publicationId}`)
        .where(sql`${incidentPublications.incidentId} = ${id}`)
        // By URL when two came out at once, so that the question, and so its remembered answer, stays the same.
        .orderBy(sql`${isShared}, coalesce(${publications.publishedAt}, ${publications.fetchedAt}), ${publications.url}`)
        .limit(1);
      return note ? excerptOf(articleText(note.content, note.title)) : null;
    },

    async markDeduplicated(id) {
      await db.update(incidents).set({ deduplicatedAt: sql`now()` }).where(sql`${incidents.id} = ${id}`);
    },

    async processed() {
      const rows = await db
        .select()
        .from(incidents)
        .where(sql`${incidents.status} <> 'dismissed' AND ${incidents.geocodedAt} IS NOT NULL AND ${incidents.deduplicatedAt} IS NOT NULL`)
        .orderBy(ORDER)
        .for("update");
      return rows.map((row) => ({ ...toDedupIncident(row), query: queryOf(row), reviewed: row.reviewedAt !== null }));
    },

    async reopen(id, { status, reviewReason, dismissalReason }) {
      await db.update(incidents).set({ status, reviewReason, dismissalReason, possibleDuplicateOf: null }).where(sql`${incidents.id} = ${id}`);
    },

    async restartDeduplication() {
      await db.update(incidents).set({ deduplicatedAt: null }).where(sql`${incidents.status} <> 'dismissed' AND ${incidents.geocodedAt} IS NOT NULL`);
    },

    async rehearse(keep, work) {
      type Result = Awaited<ReturnType<typeof work>>;
      try {
        return await db.transaction(async (tx) => {
          // A transaction runs queries, and nested transactions, as the database itself does.
          const result = await work(drizzlePlacementRepository(tx as unknown as Db));
          if (!keep) throw new Undo(result);
          return result;
        });
      } catch (error) {
        if (error instanceof Undo) return error.result as Result;
        throw error;
      }
    },

    // A transaction runs queries, and nested transactions, as the database itself does.
    decide: (work) => db.transaction((tx) => work(drizzlePlacementRepository(tx as unknown as Db))),

    async markDistinct(id, otherId) {
      await db.execute(
        sql`INSERT INTO ${distinctIncidents} (incident_id, other_id) VALUES (least(${id}::uuid, ${otherId}::uuid), greatest(${id}::uuid, ${otherId}::uuid)) ON CONFLICT DO NOTHING`,
      );
    },

    async markReviewed(id) {
      await db.update(incidents).set({ reviewedAt: sql`now()` }).where(sql`${incidents.id} = ${id}`);
    },

    pending: () => extractedWhere(db, sql`${incidents.status} = 'pending_review'`),

    async find(id) {
      const [row] = await db.select().from(incidents).where(sql`${incidents.id} = ${id}`).for("update");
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
