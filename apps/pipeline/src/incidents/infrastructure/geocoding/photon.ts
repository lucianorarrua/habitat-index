import { getUnlessRejected, type HttpClient } from "../../../http/http-client.ts";
import type { LocationPrecision } from "../../domain/extraction.ts";
import type { GeocodedPlace } from "../../domain/placement.ts";
import type { Geocoder } from "../../domain/ports.ts";
import { certainCityOf, type City, localityNames, samePlaceName } from "../../domain/locality.ts";
import { addressTexts, firstStreet, namesNeighborhood, sameStreet, streetAndNumber, streetsOfCorner } from "./place-text.ts";

type Feature = {
  geometry: { coordinates: [number, number] };
  properties: { type?: string; name?: string; street?: string; city?: string; state?: string; countrycode?: string };
};
type FeatureCollection = { features?: Feature[] };

/** What a query asks for: a street or a district, or neither, in a town of a province. */
type Asked = {
  city: string;
  state: string;
  street?: string;
  district?: string;
  /** The neighborhood and the town that the Publication names, which are no street (see `sameStreet`). */
  areas: string[];
};

export type PhotonOptions = {
  http: HttpClient;
  /** The province the urban area lies in: without it Photon finds a "Recreo" in Catamarca. */
  state: string;
  /** The locality asked when the Publication names none: the urban area's main city. */
  defaultLocality: string;
  /** The urban area's cities, so that a district given as the locality is looked for in its city. */
  cities?: City[];
  /** Whether it looks only for streets or only for areas (the neighborhood, then the locality); both by default. */
  only?: "streets" | "areas";
  /** The server to ask, always given, so that none reaches the public one by omission (see `photonServerFrom`). */
  baseUrl: string;
};

/** What each kind of OpenStreetMap result says about the place's precision. */
function precisionOf(type: string | undefined): LocationPrecision {
  if (type === "house") return "address";
  if (type === "street") return "street";
  if (type === "district" || type === "locality" || type === "neighbourhood" || type === "suburb") return "neighborhood";
  return "none";
}

/**
 * The place that Photon's answer gives in the town and on the street, or in the neighborhood, asked, or `null`: it falls
 * back to the closest name it knows anywhere. Throws when it is no answer of Photon's.
 */
function placeIn({ city, state, street, district, areas }: Asked, body: Buffer): GeocodedPlace | null {
  const { features } = JSON.parse(body.toString("utf8")) as FeatureCollection;
  if (!Array.isArray(features)) throw new Error("Photon's answer has no list of features.");
  const [feature] = features;
  if (!feature) return null;
  const { type, name, street: itsStreet, city: itsCity, state: itsState } = feature.properties;
  const precision = precisionOf(type);
  const town = precision === "none" ? name : itsCity;
  if (!itsState || !samePlaceName(itsState, state) || !town || !samePlaceName(town, city)) return null;
  if (type === "house" || type === "street") {
    const asked = street ?? district;
    const found = type === "house" ? itsStreet : name;
    if (!asked || !found || !sameStreet(asked, found, areas)) return null;
  }
  // A neighborhood is no answer for a street, though it may share its name.
  if (precision === "neighborhood" && (street || (district && !(name && namesNeighborhood(district, name))))) return null;
  const [longitude, latitude] = feature.geometry.coordinates;
  return { point: { longitude, latitude }, precision };
}

/**
 * Whether Photon's answer to the query in `url` has the place it asked for, as `placeIn` reads it, though the query does
 * not tell the neighborhood. Throws when it is no answer of Photon's.
 */
export function photonFound(url: string, body: Buffer): boolean {
  const query = new URL(url).searchParams;
  const [city, state, street, district] = ["city", "state", "street", "district"].map((name) => query.get(name) ?? undefined);
  if (!city || !state) return false;
  const place = placeIn({ city, state, street, district, areas: [city] }, body);
  // Only the town, when a street or a neighborhood in it was asked for, is not the place.
  return place !== null && (place.precision !== "none" || !(street || district));
}

/**
 * Photon (OpenStreetMap), the fallback geocoder (docs/adr/0002), always queried through its structured
 * endpoint, never as free text, and from the finest query to the coarsest: the address or street, then
 * the neighborhood, then the locality alone, which only serves to tell an Incident outside the urban
 * area. A result in another province or town, on another street or in another neighborhood, is no answer (see `placeIn`). A query it
 * rejects is no answer either: the next, coarser one tries.
 */
export function photonGeocoder({ http, state, defaultLocality, cities = [], only, baseUrl }: PhotonOptions): Geocoder {
  async function search(fields: Record<string, string>, locality: string, neighborhood: string | null) {
    const params = new URLSearchParams({ ...fields, city: locality, state, countrycode: "AR", limit: "1" });
    const response = await getUnlessRejected(http, `${baseUrl}/structured?${params}`);
    return response && placeIn({ ...fields, city: locality, state, areas: neighborhood ? [neighborhood, locality] : [locality] }, response.body);
  }

  return {
    name: "photon",
    async locate({ locationText, neighborhood, locality, precision }) {
      const streets: Record<string, string>[] = [];
      if (locationText && (precision === "address" || precision === "intersection" || precision === "street")) {
        for (const text of [...addressTexts(locationText), ...streetsOfCorner(locationText)]) {
          const address = precision === "address" ? streetAndNumber(text) : null;
          streets.push(address ? { street: address.street, housenumber: address.number } : { street: firstStreet(text) });
        }
      }
      if (only !== "areas") {
        for (const fields of streets) {
          // In the locality as given: a street of a district may have a namesake elsewhere in its city.
          const place = await search(fields, locality ?? defaultLocality, neighborhood);
          if (place) return place;
        }
      }
      if (only === "streets") return null;
      const city = locality === null ? undefined : (certainCityOf(cities, locality)?.name ?? undefined);
      const [named] = locality === null ? [] : localityNames(locality);
      const part = city && named && !samePlaceName(named, city) ? named : null;
      const town = city ?? locality ?? defaultLocality;
      const district = neighborhood ?? part ?? (precision === "neighborhood" ? locationText : null);
      const areas: Record<string, string>[] = district ? [{ district }, {}] : [{}];
      for (const fields of areas) {
        const place = await search(fields, town, neighborhood);
        if (place) return place;
      }
      return null;
    },
  };
}
