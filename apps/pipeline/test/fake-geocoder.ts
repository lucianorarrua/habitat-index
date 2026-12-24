import type { Point } from "@habitat/shared";
import type { Geocoder, LocationPrecision, PlaceQuery } from "../src/incidents/index.ts";

/**
 * A fake geocoder that knows the places a test teaches it, keyed by the text it is asked for: the
 * location text, else the neighborhood, else the locality. It records every query, so a test can tell
 * which geocoder resolved a place and which was never reached, and can go down like a real service.
 */
export function fakeGeocoder(name = "fake-georef") {
  const places = new Map<string, { point: Point; precision: LocationPrecision }>();
  const queries: PlaceQuery[] = [];
  let outage = false;
  let meanwhile: (() => Promise<unknown>) | undefined;

  const geocoder: Geocoder = {
    name,
    async locate(query) {
      queries.push(query);
      const other = meanwhile;
      meanwhile = undefined;
      await other?.();
      if (outage) throw new Error(`GET ${name} answered 521`);
      for (const key of [query.locationText, query.neighborhood, query.locality]) {
        const place = key ? places.get(key) : undefined;
        if (place) return place;
      }
      return null;
    },
  };

  return {
    geocoder,
    queries,
    /** Teaches it a place: `[longitude, latitude]` at the given precision (address by default). */
    knows(key: string, [longitude, latitude]: [number, number], precision: LocationPrecision = "address") {
      places.set(key, { point: { longitude, latitude }, precision });
    },
    /** From now on every query fails, as when the service is down. */
    goDown() {
      outage = true;
    },
    /** Runs `work` in the middle of the next query, as another process would. */
    onceAsked(work: () => Promise<unknown>) {
      meanwhile = work;
    },
    reset() {
      outage = false;
      meanwhile = undefined;
      places.clear();
      queries.length = 0;
    },
  };
}

export type FakeGeocoder = ReturnType<typeof fakeGeocoder>;

/** Known points of Gran Santa Fe and around it, as [longitude, latitude]. */
export const PLACES = {
  downtownSantaFe: [-60.7, -31.633],
  colastine: [-60.6, -31.64],
  santoTome: [-60.765, -31.665],
  recreo: [-60.733, -31.492],
  parana: [-60.523, -31.732],
} as const satisfies Record<string, [number, number]>;
