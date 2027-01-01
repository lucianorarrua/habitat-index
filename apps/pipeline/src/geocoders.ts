import type { Db } from "@habitat/db";
import { fetchHttpClient, type HttpClient } from "./http/http-client.ts";
import { sharedPace } from "./http/shared-pace.ts";
import {
  cornerGeocoder,
  type Geocoder,
  georefFound,
  georefGeocoder,
  georefStreetGeocoder,
  georefTownGeocoder,
  landmarkGeocoder,
  neighborhoodGeocoder,
  photonFound,
  photonGeocoder,
  rememberingAnswers,
} from "./incidents/index.ts";
import type { PhotonServer } from "./settings.ts";
import type { UrbanArea } from "./urban-areas/index.ts";

/** How the geocoders reach the services they ask. */
export type GeocodingServices = {
  georef: HttpClient;
  photon: { http: HttpClient; baseUrl: string };
};

export type GeocodingServicesOptions = {
  /** The pipeline's access to the web, which already spaces out this process's requests. */
  http: HttpClient;
  photon: PhotonServer;
  /** Access to the web with no wait between requests: Photon's pace is set here. */
  unpacedHttp?: HttpClient;
  /** The least time between two requests to a Photon that is not local. */
  photonIntervalMs?: number;
  now?: () => Date;
};

/**
 * The geocoding services, which keep their answers in the database (see `rememberingAnswers`). Every process of the
 * pipeline shares one pace against a Photon that is not local, since the public one blocks who exceeds it; the local one is asked at
 * full speed. Only the server given is asked: when the local one is down, nothing goes to the public one.
 */
export function geocodingServices(
  db: Db,
  { http, photon: { baseUrl, isLocal }, unpacedHttp = fetchHttpClient({ minIntervalMs: 0 }), photonIntervalMs, now }: GeocodingServicesOptions,
): GeocodingServices {
  const photonHttp = isLocal ? unpacedHttp : sharedPace(db, unpacedHttp, { minIntervalMs: photonIntervalMs });
  return {
    georef: rememberingAnswers(db, http, { found: georefFound, now }),
    photon: { http: rememberingAnswers(db, photonHttp, { found: photonFound, now }), baseUrl },
  };
}

/**
 * The geocoders of an urban area, in the order they are asked: first its landmarks, placed no finer than a neighborhood but
 * which the others would mistake for a street or an area of that name, and its corners, of which the others would only find
 * one street; then Georef's streets, as the text words them and by Georef's own names, and OpenStreetMap's
 * (docs/adr/0002), the neighborhoods they do not know, OpenStreetMap's areas, and the towns that only tell an Incident
 * lies elsewhere.
 */
export function geocodersFor({ province, mainLocality, cities, places }: UrbanArea, { georef, photon }: GeocodingServices): Geocoder[] {
  const known = { places, cities, defaultLocality: mainLocality };
  const openStreetMap = { ...photon, state: province, defaultLocality: mainLocality, cities };
  return [
    landmarkGeocoder(known),
    cornerGeocoder(known),
    georefGeocoder({ http: georef, province, defaultLocality: mainLocality, cities }),
    georefStreetGeocoder({ http: georef, province, cities }),
    photonGeocoder({ ...openStreetMap, only: "streets" }),
    neighborhoodGeocoder(known),
    photonGeocoder({ ...openStreetMap, only: "areas" }),
    georefTownGeocoder({ http: georef, province, cities }),
  ];
}
