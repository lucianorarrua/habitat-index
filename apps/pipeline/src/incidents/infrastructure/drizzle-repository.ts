import { type Db, schema, type SQL, sql } from "@habitat/db";
import { type CrimeType, isAnywhereOnStreet, TIME_ZONE } from "@habitat/shared";
import type { DismissalReason, IncidentStatus, LocationPrecision, ReviewReason, Vehicle } from "../domain/extraction.ts";
import type { ExportableIncident, SupportingPublication } from "../domain/incident.ts";
import type { ExtractedIncidentRecord, IncidentRepository } from "../domain/ports.ts";

const { incidents, incidentPublications, publications, sources, urbanAreas } = schema;

/**
 * The extracted Incidents that meet `condition`, with their provenance, their place and the Publications
 * that support them, ordered by date.
 */
export async function extractedWhere(db: Db, condition?: SQL): Promise<ExtractedIncidentRecord[]> {
  const rows = await db
    .select({ incident: incidents, urls: sql<string[]>`array_agg(${publications.url} ORDER BY ${publications.url})` })
    .from(incidents)
    .innerJoin(incidentPublications, sql`${incidentPublications.incidentId} = ${incidents.id}`)
    .innerJoin(publications, sql`${publications.id} = ${incidentPublications.publicationId}`)
    .where(condition)
    .groupBy(incidents.id)
    .orderBy(incidents.occurredOn, incidents.locationText, incidents.id);
  // The stored values come from the domain's rules, which close each one to its allowed set.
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
    dismissalReason: row.dismissalReason as DismissalReason | null,
    // Extracted Incidents are always stored with their provenance.
    provenance: row.provenance!,
    publicationUrls: urls,
    location: row.location ? { longitude: row.location[0], latitude: row.location[1] } : null,
    geocodedPrecision: row.geocodedPrecision as LocationPrecision | null,
    urbanArea: row.urbanAreaSlug,
    possibleDuplicateOf: row.possibleDuplicateOf,
  }));
}

export function drizzleIncidentRepository(db: Db): IncidentRepository {
  return {
    async exportable(slug) {
      const [area] = await db.select({ slug: urbanAreas.slug }).from(urbanAreas).where(sql`${urbanAreas.slug} = ${slug}`);
      if (!area) return undefined;
      const supporting = sql<SupportingPublication[]>`json_agg(json_build_object(
          'url', ${publications.url},
          'source', ${sources.name},
          'publishedOn', to_char(coalesce(${publications.publishedAt}, ${publications.fetchedAt}) AT TIME ZONE ${TIME_ZONE}, 'YYYY-MM-DD')
        ) ORDER BY coalesce(${publications.publishedAt}, ${publications.fetchedAt}), ${publications.url})`;
      const rows = await db
        .select({ incident: incidents, publications: supporting })
        .from(incidents)
        .innerJoin(urbanAreas, sql`${urbanAreas.slug} = ${slug} AND ST_Contains(${urbanAreas.polygon}, ${incidents.location})`)
        .innerJoin(incidentPublications, sql`${incidentPublications.incidentId} = ${incidents.id}`)
        .innerJoin(publications, sql`${publications.id} = ${incidentPublications.publicationId}`)
        .innerJoin(sources, sql`${sources.slug} = ${publications.sourceSlug}`)
        // One still waiting to be compared may repeat another: it is left out until deduplication gets to it.
        .where(sql`${incidents.status} = 'confirmed' AND ${incidents.deduplicatedAt} IS NOT NULL`)
        .groupBy(incidents.id)
        .orderBy(incidents.occurredOn, incidents.id);
      // The join on the polygon only lets through Incidents with a location.
      return rows.map(({ incident: row, publications }): ExportableIncident => ({
        id: row.id,
        crimeType: row.crimeType as CrimeType,
        occurredOn: row.occurredOn,
        occurredOnApproximate: row.occurredOnApproximate,
        title: row.title ?? "",
        locationText: row.locationText,
        neighborhood: row.neighborhood,
        locality: row.localityHint,
        vehicle: row.vehicle as Vehicle | null,
        geocodedPrecision: (row.geocodedPrecision ?? "none") as LocationPrecision,
        isAnywhereOnStreet: isAnywhereOnStreet(row.locationPrecision as LocationPrecision | null, row.geocodedPrecision as LocationPrecision | null),
        coordinates: { longitude: row.location![0], latitude: row.location![1] },
        publications,
      }));
    },

    extracted: () => extractedWhere(db),
  };
}
