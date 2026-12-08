import { getUnlessRejected, type HttpClient } from "../../../http/http-client.ts";
import type { LocationPrecision } from "../../domain/extraction.ts";
import type { Geocoder } from "../../domain/ports.ts";
import { samePlaceName } from "../../domain/placement.ts";
import { addressText, firstStreet, streetAndNumber } from "./place-text.ts";

const API = "https://photon.komoot.io";

type Feature = {
  geometry: { coordinates: [number, number] };
  properties: { type?: string; name?: string; city?: string; state?: string; countrycode?: string };
};
type FeatureCollection = { features?: Feature[] };

export type PhotonOptions = {
  http: HttpClient;
  /** The province the urban area lies in: without it Photon finds a "Recreo" in Catamarca. */
  state: string;
  /** The locality asked when the Publication names none: the urban area's main city. */
  defaultLocality: string;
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
 * area. A result in another province or town is no answer: Photon falls back to the closest name it
 * knows anywhere. A query it rejects is no answer either: the next, coarser one tries.
 */
export function photonGeocoder({ http, state, defaultLocality, baseUrl = API }: PhotonOptions): Geocoder {
  async function search(fields: Record<string, string>, locality: string) {
    const params = new URLSearchParams({ ...fields, city: locality, state, countrycode: "AR", limit: "1" });
    const response = await getUnlessRejected(http, `${baseUrl}/structured?${params}`);
    if (!response) return null;
    const [feature] = (JSON.parse(response.body.toString("utf8")) as FeatureCollection).features ?? [];
    if (!feature) return null;
    const { type, name, city, state: foundState } = feature.properties;
    const town = precisionOf(type) === "none" ? name : city;
    if (!foundState || !samePlaceName(foundState, state) || !town || !samePlaceName(town, locality)) return null;
    const [longitude, latitude] = feature.geometry.coordinates;
    return { point: { longitude, latitude }, precision: precisionOf(type) };
  }

  return {
    name: "photon",
    async locate({ locationText, neighborhood, locality, precision }) {
      const town = locality ?? defaultLocality;
      const queries: Record<string, string>[] = [];
      if (locationText && (precision === "address" || precision === "intersection" || precision === "street")) {
        const text = addressText(locationText);
        const address = precision === "address" ? streetAndNumber(text) : null;
        queries.push(address ? { street: address.street, housenumber: address.number } : { street: firstStreet(text) });
      }
      const district = neighborhood ?? (precision === "neighborhood" ? locationText : null);
      if (district) queries.push({ district });
      queries.push({});
      for (const fields of queries) {
        const place = await search(fields, town);
        if (place) return place;
      }
      return null;
    },
  };
}
