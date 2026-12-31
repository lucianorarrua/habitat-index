import type { Point } from "@habitat/shared";
import type { PlaceQuery } from "../../domain/placement.ts";
import { certainCityOf, type City, isInAnotherCity, normalizePlaceName, samePlaceName, withoutAccents } from "../../domain/locality.ts";
import type { Geocoder } from "../../domain/ports.ts";
import { addressText, addressTexts, cornerStreets, mentionsNeighborhood, namesNeighborhood } from "./place-text.ts";

/** A place with a verified point (see the urban area's own list). */
type KnownPlace = { kind: "landmark" | "neighborhood" | "corner"; names: string[]; city: string; within?: string; except?: string[]; point: Point };

export type KnownPlacesOptions = { places: KnownPlace[]; cities: City[]; defaultLocality: string };

const words = (text: string) => ` ${normalizePlaceName(text).split(/[^a-z0-9ªº]+/).filter(Boolean).join(" ")} `;
const mentions = (text: string | null, name: string) => words(text ?? "").includes(words(name));

/**
 * Whether the text goes on after the name with the town it lies in, which is not `city`: "Terminal de Ómnibus de Rosario".
 * A capital tells a name from what only describes the place, as in "de la ciudad" or "de calle Belgrano".
 */
function isOfAnotherTown(text: string | null, name: string, city: City): boolean {
  const nameWords = words(name).trim().split(" ").join("[^a-z0-9ªº]+");
  const town = new RegExp(`(?<![a-z0-9])${nameWords}\\s+de\\s+(?:la\\s+(?:ciudad|localidad)\\s+de\\s+)?((?-i:\\p{Lu}).*)`, "iu");
  const [, rest] = town.exec(withoutAccents(text ?? "")) ?? [];
  return rest !== undefined && ![city.name, ...city.districts, ...city.neighborhoods].some((part) => words(rest).startsWith(words(part)));
}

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
          // With no locality given, the default one says nothing of which of the two it is.
          (query.locality !== null || !isInAnotherCity(cities, itsCity, names)) &&
          !names.some((name) => [query.locationText, query.neighborhood].some((text) => isOfAnotherTown(text, name, city))) &&
          names.some((name) => where(query).some((text) => text !== null && (isNamed(text, name) || isNamed(text, `${name} de ${itsCity}`)))) &&
          !except.some((word) => where(query).some((text) => mentions(text, word))) &&
          (within === undefined || [query.locationText, query.neighborhood, query.locality].some((text) => mentions(text, within))),
      );
      // But for a corner, never finer than a neighborhood: the point says where the place is, not which door the Incident happened at.
      return place ? { point: place.point, precision: kind === "corner" ? "intersection" : "neighborhood" } : null;
    },
  };
}

/**
 * The landmarks of the urban area, for a place worded by one: asked before any other geocoder, which would look for a
 * neighborhood or a street of that name. A door number or a corner says more, so it is left to them. So is a text that
 * also names the neighborhood given, where the landmark is a reference: "barrio Candioti Norte, a diez cuadras del
 * Parque del Sur".
 */
export const landmarkGeocoder = (options: KnownPlacesOptions): Geocoder => {
  const landmarks = knownPlaces("landmark", options, ({ locationText }) => [locationText], mentions);
  const landmarkNames = options.places.filter(({ kind }) => kind === "landmark").flatMap(({ names }) => names);
  // Without the landmarks' own names, since "Cárcel de Las Flores" does not say that it is in barrio Las Flores.
  const besideLandmarks = (text: string) => landmarkNames.reduce((rest, name) => rest.replaceAll(words(name), " "), words(text));
  const isInNeighborhood = ({ locationText, neighborhood }: PlaceQuery) =>
    neighborhood !== null && mentionsNeighborhood(besideLandmarks(locationText ?? ""), neighborhood);
  return {
    ...landmarks,
    locate: async (query) =>
      query.precision === "address" || query.precision === "intersection" || isInNeighborhood(query) ? null : landmarks.locate(query),
  };
};

/**
 * The corners that Georef does not find, for a place given as the corner of both their streets (`names` and `within`). A
 * street that the text only mentions is a reference to another corner: "López y Planes e Iturraspe, cerca de bulevar
 * Pellegrini".
 */
export const cornerGeocoder = (options: KnownPlacesOptions): Geocoder => {
  const places = options.places.filter(({ kind }) => kind === "corner");
  return {
    name: "known-places",
    async locate(query) {
      if (query.precision !== "intersection") return null;
      const [corner] = addressTexts(query.locationText ?? "", query.neighborhood).flatMap((text) => {
        const streets = cornerStreets(text);
        return streets ? [streets] : [];
      });
      if (!corner) return null;
      const isCornerOf = ({ names, within }: KnownPlace) =>
        [corner, corner.toReversed()].some(
          ([one, other]) => mentions(one!, addressText(within ?? "")) && names.some((name) => mentions(other!, name)),
        );
      return knownPlaces("corner", { ...options, places: places.filter(isCornerOf) }, ({ locationText }) => [locationText], mentions).locate(query);
    },
  };
};

/**
 * The parts of a text that hold a name, which is capitalized: "Hospital Cullen, la guardia" does not name La Guardia. An
 * article's capital only starts the text: "La guardia, Hospital Cullen" does not name it either.
 */
const namingParts = (text: string) => text.split(/[,;()]/).filter((part) => /\p{Lu}/u.test(part.replace(/^\s*(?:el|la|los|las)\s+/i, "")));

/**
 * The neighborhoods the geocoders do not know or put elsewhere, by their whole name (see `namesNeighborhood`): asked once
 * no street was found, before looking for areas. What the text says of the place is read only when no neighborhood is
 * given, since it may name another one nearby: "barrio Candioti Norte, cerca de barrio Barranquitas".
 */
export const neighborhoodGeocoder = (options: KnownPlacesOptions): Geocoder =>
  knownPlaces(
    "neighborhood",
    options,
    ({ neighborhood, locality, locationText, precision }) => [
      neighborhood,
      locality,
      ...(neighborhood === null && precision === "neighborhood" ? namingParts(locationText ?? "") : []),
    ],
    namesNeighborhood,
  );
