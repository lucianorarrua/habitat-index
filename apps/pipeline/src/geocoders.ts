import type { HttpClient } from "./http/http-client.ts";
import { type Geocoder, georefGeocoder, georefTownGeocoder, landmarkGeocoder, neighborhoodGeocoder, photonGeocoder } from "./incidents/index.ts";
import type { UrbanArea } from "./urban-areas/index.ts";

/**
 * The geocoders of an urban area, in the order they are asked: first its landmarks, placed no finer than a neighborhood but
 * which the others would mistake for a street or an area of that name; then Georef's and OpenStreetMap's streets
 * (docs/adr/0002), the neighborhoods they do not know, OpenStreetMap's areas, and the towns that only tell an Incident
 * lies elsewhere.
 */
export function geocodersFor({ province, mainLocality, cities, places }: UrbanArea, http: HttpClient): Geocoder[] {
  const known = { places, cities, defaultLocality: mainLocality };
  const photon = { http, state: province, defaultLocality: mainLocality, cities };
  return [
    landmarkGeocoder(known),
    georefGeocoder({ http, province, defaultLocality: mainLocality, cities }),
    photonGeocoder({ ...photon, only: "streets" }),
    neighborhoodGeocoder(known),
    photonGeocoder({ ...photon, only: "areas" }),
    georefTownGeocoder({ http, province, cities }),
  ];
}
