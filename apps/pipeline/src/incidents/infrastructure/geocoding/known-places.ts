import type { Point } from "@habitat/shared";
import type { PlaceQuery } from "../../domain/placement.ts";
import { certainCityOf, type City, normalizePlaceName, samePlaceName } from "../../domain/locality.ts";
import type { Geocoder } from "../../domain/ports.ts";
import { namesNeighborhood } from "./place-text.ts";

/** A place with a verified point (see the urban area's own list). */
type KnownPlace = { kind: "landmark" | "neighborhood"; names: string[]; city: string; within?: string; except?: string[]; point: Point };

export type KnownPlacesOptions = { places: KnownPlace[]; cities: City[]; defaultLocality: string };

const words = (text: string) => ` ${normalizePlaceName(text).split(/[^a-z0-9ªº]+/).filter(Boolean).join(" ")} `;
const mentions = (text: string | null, name: string) => words(text ?? "").includes(words(name));

function knownPlaces(
  kind: KnownPlace["kind"],
  { places, cities, defaultLocality }: KnownPlacesOptions,
  where: (query: PlaceQuery) => (string | null)[],
  isNamed: (text: string, name: string) => boolean,
): Geocoder {
  const ofKind = places.filter((place) => place.kind === kind);
  return {
    name: "known-places",
    async locate(query) {
      const city = certainCityOf(cities, query.locality ?? defaultLocality);
      const place = ofKind.find(
        ({ names, city: itsCity, within, except = [] }) =>
          city !== null &&
          samePlaceName(city.name, itsCity) &&
          names.some((name) => where(query).some((text) => text !== null && (isNamed(text, name) || isNamed(text, `${name} de ${itsCity}`)))) &&
          !except.some((word) => where(query).some((text) => mentions(text, word))) &&
          (within === undefined || [query.locationText, query.neighborhood, query.locality].some((text) => mentions(text, within))),
      );
      // Never finer than a neighborhood: the point says where the place is, not which door the Incident happened at.
      return place ? { point: place.point, precision: "neighborhood" } : null;
    },
  };
}

/**
 * The landmarks of the urban area, for a place worded by one: asked before any other geocoder, which would look for a
 * neighborhood or a street of that name. A door number or a corner says more, so it is left to them.
 */
export const landmarkGeocoder = (options: KnownPlacesOptions): Geocoder => {
  const landmarks = knownPlaces("landmark", options, ({ locationText }) => [locationText], mentions);
  return {
    ...landmarks,
    locate: async (query) => (query.precision === "address" || query.precision === "intersection" ? null : landmarks.locate(query)),
  };
};

/** The parts of a text that hold a name, which is capitalized: "Hospital Cullen, la guardia" does not name La Guardia. */
const namingParts = (text: string) => text.split(/[,;()]/).filter((part) => /\p{Lu}/u.test(part));

/**
 * The neighborhoods the geocoders do not know or put elsewhere, by their whole name (see `namesNeighborhood`): asked once
 * no street was found, before looking for areas.
 */
export const neighborhoodGeocoder = (options: KnownPlacesOptions): Geocoder =>
  knownPlaces(
    "neighborhood",
    options,
    ({ neighborhood, locality, locationText, precision }) => [neighborhood, locality, ...(precision === "neighborhood" ? namingParts(locationText ?? "") : [])],
    namesNeighborhood,
  );
