import { type GeocodedPlace, mayShareLocality } from "../incidents/index.ts";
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
      (a.duplicateGroup !== null && a.duplicateGroup === b.duplicateGroup ? duplicates : distinct).push(pair);
    }
  });
  return { duplicates, distinct };
}

/** The share of `pairs` within the thresholds: for duplicates it is recall, for the rest it is the false candidates. */
export const within = (pairs: GoldPair[], meters: number, days: number) => pairs.filter((p) => p.meters <= meters && p.days <= days);

/** An Incident with no place and the located ones, reported no later than it, that it could be a report of. */
export type UnlocatedMatch = { incident: PlacedGold; candidates: PlacedGold[] };

const sameIncident = (a: PlacedGold, b: PlacedGold) => a.duplicateGroup !== null && a.duplicateGroup === b.duplicateGroup;

/**
 * The matching deduplication does not do: each labeled Incident of the urban area that got no place, with
 * the located ones it would be compared with, the closest in date first. They follow the rules of the
 * matching it does do (same type, `days` or less apart, localities that may be the same, another
 * Publication). The reports of one duplicate group count once, as deduplication would have merged them.
 * The labels say which day a note came out, not the time, so a candidate of the same day counts.
 */
export function unlocatedMatches(incidents: PlacedGold[], days: number): UnlocatedMatch[] {
  const inside = incidents.filter((i) => i.inUrbanArea);
  return inside
    .filter((incident) => !located(incident))
    .map((incident) => {
      const apart = (other: PlacedGold) => daysBetween(incident.occurredOn, other.occurredOn);
      const candidates = inside
        .filter(
          (other) =>
            located(other) &&
            other.crimeType === incident.crimeType &&
            other.publicationId !== incident.publicationId &&
            other.publishedOn <= incident.publishedOn &&
            apart(other) <= days &&
            mayShareLocality({ localityHint: incident.locality }, { localityHint: other.locality }),
        )
        .sort((a, b) => apart(a) - apart(b));
      return { incident, candidates: candidates.filter((c, i) => !candidates.slice(0, i).some((earlier) => sameIncident(earlier, c))) };
    });
}

/** The model calls that comparing it costs, at most `limit`: it stops at the right Incident if the model recognizes it. */
export function callsFor({ incident, candidates }: UnlocatedMatch, limit: number, recognized: boolean): number {
  const right = candidates.slice(0, limit).findIndex((candidate) => sameIncident(candidate, incident));
  return recognized && right >= 0 ? right + 1 : Math.min(candidates.length, limit);
}

/** Whether the Incident it reports again is among the first `limit` candidates. */
export const findsItsIncident = ({ incident, candidates }: UnlocatedMatch, limit: number) =>
  candidates.slice(0, limit).some((candidate) => sameIncident(candidate, incident));
