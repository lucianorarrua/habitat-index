import type { GeocodedPlace } from "../incidents/index.ts";
import type { GoldPlacedIncident } from "./golden-set.ts";

export type PlacedGold = GoldPlacedIncident & { place: GeocodedPlace | null };

/** Two labeled Incidents of the same type, how far apart they were geocoded and how many days apart they are. */
export type GoldPair = {
  a: PlacedGold;
  b: PlacedGold;
  meters: number;
  days: number;
  /** Both placed at an address or an intersection. */
  precise: boolean;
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
const PRECISE = new Set(["address", "intersection"]);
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
        precise: PRECISE.has(a.place!.precision) && PRECISE.has(b.place!.precision),
      };
      (a.duplicateGroup !== null && a.duplicateGroup === b.duplicateGroup ? duplicates : distinct).push(pair);
    }
  });
  return { duplicates, distinct };
}

/** The share of `pairs` within the thresholds: for duplicates it is recall, for the rest it is the false candidates. */
export const within = (pairs: GoldPair[], meters: number, days: number) => pairs.filter((p) => p.meters <= meters && p.days <= days);
