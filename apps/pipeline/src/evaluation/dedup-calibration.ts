import { type City, DEDUP_RADIUS_METERS, DEDUP_WINDOW_DAYS, type DedupIncident, type DuplicateQuestion, type GeocodedPlace, mayBeSameCrime, mayBeSameUnlocated, mayShareLocality } from "../incidents/index.ts";
import type { GoldPlacedIncident } from "./golden-set.ts";

export type PlacedGold = GoldPlacedIncident & { place: GeocodedPlace | null };

/** Two labeled Incidents of the same type, how far apart they were geocoded and how many days apart they are. */
export type GoldPair = {
  a: PlacedGold;
  b: PlacedGold;
  meters: number;
  days: number;
};

const EARTH_RADIUS_METERS = 6_371_008.8;

/** Great-circle distance, close enough to PostGIS's geography distance at a city's scale. */
export function metersBetween(a: GeocodedPlace["point"], b: GeocodedPlace["point"]): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

const daysBetween = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
/** Whether the labels say both report one Incident. */
const sameIncident = (a: PlacedGold, b: PlacedGold) => a.duplicateGroup !== null && a.duplicateGroup === b.duplicateGroup;
const located = (incident: PlacedGold) => incident.place !== null && incident.place.precision !== "none";

/**
 * Splits every pair of geocoded labeled Incidents of the same type, from different Publications (one
 * Publication never reports one Incident twice), into true duplicates (same `dup-NN` group) and the rest.
 */
export function goldPairs(incidents: PlacedGold[]): { duplicates: GoldPair[]; distinct: GoldPair[] } {
  const placed = incidents.filter(located);
  const duplicates: GoldPair[] = [];
  const distinct: GoldPair[] = [];
  placed.forEach((a, i) => {
    for (const b of placed.slice(i + 1)) {
      if (a.crimeType !== b.crimeType || a.publicationId === b.publicationId) continue;
      const pair = {
        a,
        b,
        meters: metersBetween(a.place!.point, b.place!.point),
        days: daysBetween(a.occurredOn, b.occurredOn),
      };
      (sameIncident(a, b) ? duplicates : distinct).push(pair);
    }
  });
  return { duplicates, distinct };
}

/** The share of `pairs` within the thresholds: for duplicates it is recall, for the rest it is the false candidates. */
export const within = (pairs: GoldPair[], meters: number, days: number) => pairs.filter((p) => p.meters <= meters && p.days <= days);

/** An Incident with no place and the located ones, reported no later than it, that it could be a report of. */
export type UnlocatedMatch = { incident: PlacedGold; candidates: PlacedGold[] };

/**
 * How often a report with no place could be of an Incident already on the map: each labeled Incident of the urban area that got no place, with
 * the located ones it would be compared with, the closest in date first. They follow looser rules than
 * deduplication, which also asks for a place named in common (same type, `days` or less apart, localities that may be the same, another
 * Publication). The reports of one duplicate group count once when they lie within `meters`, as deduplication
 * would have merged them; farther apart, they are still two Incidents, and each one a candidate.
 * The labels say which day a note came out, not the time, so a candidate of the same day counts.
 */
export function unlocatedMatches(incidents: PlacedGold[], meters: number, days: number, cities: City[]): UnlocatedMatch[] {
  const merged = (a: PlacedGold, b: PlacedGold) =>
    sameIncident(a, b) && metersBetween(a.place!.point, b.place!.point) <= meters && daysBetween(a.occurredOn, b.occurredOn) <= days;
  const inside = incidents.filter((i) => i.inUrbanArea);
  return inside
    .filter((incident) => !located(incident))
    .map((incident) => {
      const daysApart = (other: PlacedGold) => daysBetween(incident.occurredOn, other.occurredOn);
      const candidates = inside
        .filter(
          (other) =>
            located(other) &&
            other.crimeType === incident.crimeType &&
            other.publicationId !== incident.publicationId &&
            other.publishedOn <= incident.publishedOn &&
            daysApart(other) <= days &&
            mayShareLocality(cities, { localityHint: incident.locality }, { localityHint: other.locality }),
        )
        .sort((a, b) => daysApart(a) - daysApart(b));
      return { incident, candidates: candidates.filter((c, i) => !candidates.slice(0, i).some((earlier) => merged(earlier, c))) };
    });
}

/**
 * What comparing each match with its first `limit` candidates would find and cost: `modelCalls` if the
 * model stops at the right Incident whenever it is there, `modelCallsAtMost` if it never recognizes it.
 */
export function summarizeUnlocated(matches: UnlocatedMatch[], limit: number) {
  const summary = { unlocated: matches.length, withCandidates: 0, withTheirIncident: 0, modelCalls: 0, modelCallsAtMost: 0 };
  for (const { incident, candidates } of matches) {
    const asked = candidates.slice(0, limit);
    const right = asked.findIndex((candidate) => sameIncident(candidate, incident));
    if (asked.length > 0) summary.withCandidates++;
    if (right >= 0) summary.withTheirIncident++;
    summary.modelCalls += right >= 0 ? right + 1 : asked.length;
    summary.modelCallsAtMost += asked.length;
  }
  return summary;
}

/** A labeled Incident as deduplication would compare it. */
export const asDedupIncident = (gold: PlacedGold, index: number): DedupIncident => ({
  id: `${gold.publicationId}#${index}`,
  crimeType: gold.crimeType,
  occurredOn: gold.occurredOn,
  occurredOnApproximate: gold.approximate,
  locationText: gold.locationText,
  neighborhood: gold.neighborhood,
  localityHint: gold.locality,
  locationPrecision: gold.locationPrecision,
  vehicle: null,
  title: gold.title,
  location: located(gold) ? gold.place!.point : null,
  geocodedPrecision: gold.place?.precision ?? null,
  urbanArea: "gran-santa-fe",
  geocoder: null,
  possibleDuplicateOf: null,
  ...(located(gold)
    ? { status: "confirmed", reviewReason: null, dismissalReason: null }
    : { status: "pending_review", reviewReason: "unresolved_location", dismissalReason: null }),
});

/**
 * The questions about labeled Incidents of the urban area that only the comparisons with no useful distance ask (a
 * neighborhood or a street far away, or no place at all), each with whether the labels say it is one Incident.
 */
export function looseQuestions(incidents: PlacedGold[], cities: City[]): { question: DuplicateQuestion; same: boolean }[] {
  const inside = incidents.filter((i) => i.inUrbanArea).map((gold, i) => ({ gold, incident: asDedupIncident(gold, i) }));
  return inside.flatMap((a, i) =>
    inside.slice(i + 1).flatMap((b) => {
      if (a.gold.publicationId === b.gold.publicationId || daysBetween(a.gold.occurredOn, b.gold.occurredOn) > DEDUP_WINDOW_DAYS) return [];
      const both = located(a.gold) && located(b.gold);
      const meters = both ? metersBetween(a.gold.place!.point, b.gold.place!.point) : null;
      const asked =
        meters === null
          ? (located(a.gold) || located(b.gold)) && mayBeSameUnlocated(cities, a.incident, b.incident)
          : meters > DEDUP_RADIUS_METERS && mayBeSameCrime(cities, a.incident, b.incident, meters);
      return asked ? [{ question: { a: a.incident, b: b.incident, distanceMeters: null }, same: sameIncident(a.gold, b.gold) }] : [];
    }),
  );
}
