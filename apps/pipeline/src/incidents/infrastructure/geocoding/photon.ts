import { getUnlessRejected, type HttpClient } from "../../../http/http-client.ts";
import type { LocationPrecision } from "../../domain/extraction.ts";
import type { Geocoder } from "../../domain/ports.ts";
import { certainCityOf, type City, localityNames, samePlaceName } from "../../domain/locality.ts";
import { addressTexts, firstStreet, sameStreet, streetAndNumber } from "./place-text.ts";

const API = "https://photon.komoot.io";

type Feature = {
  geometry: { coordinates: [number, number] };
  properties: { type?: string; name?: string; street?: string; city?: string; state?: string; countrycode?: string };
};
type FeatureCollection = { features?: Feature[] };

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
  baseUrl?: string;
};

/** What each kind of OpenStreetMap result says about the place's precision. */
function precisionOf(type: string | undefined): LocationPrecision {
  if (type === "house") return "address";
  if (type === "street") return "street";
  if (type === "district" || type === "locality" || type === "neighbourhood" || type === "suburb") return "neighborhood";
  return "none";
}

/**
 * Photon (OpenStreetMap), the fallback geocoder (docs/adr/0002), always queried through its structured
 * endpoint, never as free text, and from the finest query to the coarsest: the address or street, then
 * the neighborhood, then the locality alone, which only serves to tell an Incident outside the urban
 * area. A result in another province or town, or on another street, is no answer: Photon falls back to the
 * closest name it knows anywhere. A query it rejects is no answer either: the next, coarser one tries.
 */
export function photonGeocoder({ http, state, defaultLocality, cities = [], only, baseUrl = API }: PhotonOptions): Geocoder {
  async function search(fields: Record<string, string>, locality: string, neighborhood: string | null) {
    const params = new URLSearchParams({ ...fields, city: locality, state, countrycode: "AR", limit: "1" });
    const response = await getUnlessRejected(http, `${baseUrl}/structured?${params}`);
    if (!response) return null;
    const [feature] = (JSON.parse(response.body.toString("utf8")) as FeatureCollection).features ?? [];
    if (!feature) return null;
    const { type, name, street, city, state: foundState } = feature.properties;
    const town = precisionOf(type) === "none" ? name : city;
    if (!foundState || !samePlaceName(foundState, state) || !town || !samePlaceName(town, locality)) return null;
    if (type === "house" || type === "street") {
      const asked = fields.street ?? fields.district;
      const found = type === "house" ? street : name;
      if (!asked || !found || !sameStreet(asked, found, neighborhood ? [neighborhood, locality] : [locality])) return null;
    }
    const [longitude, latitude] = feature.geometry.coordinates;
    return { point: { longitude, latitude }, precision: precisionOf(type) };
  }

  return {
    name: "photon",
    async locate({ locationText, neighborhood, locality, precision }) {
      const streets: Record<string, string>[] = [];
      if (locationText && (precision === "address" || precision === "intersection" || precision === "street")) {
        for (const text of addressTexts(locationText)) {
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
