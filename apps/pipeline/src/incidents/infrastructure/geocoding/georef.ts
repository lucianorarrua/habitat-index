import { getUnlessRejected, type HttpClient } from "../../../http/http-client.ts";
import type { LocationPrecision } from "../../domain/extraction.ts";
import type { Geocoder } from "../../domain/ports.ts";
import { addressText } from "./place-text.ts";

const API = "https://apis.datos.gob.ar/georef/api";

type Street = { nombre: string | null };
type GeorefAddress = {
  altura: { valor: number | null } | null;
  calle: Street | null;
  calle_cruce_1: Street | null;
  localidad_censal: { nombre: string | null } | null;
  /** Its schema allows a known address with no point, though no recorded answer has come so. */
  ubicacion: { lat: number | null; lon: number | null } | null;
};
type GeorefResponse = { direcciones?: GeorefAddress[] };

export type GeorefOptions = {
  http: HttpClient;
  /** The province the urban area lies in: without it Georef finds a "Santo Tomé" in Corrientes. */
  province: string;
  /** The census locality asked when the Publication names none: the urban area's main city. */
  defaultLocality: string;
  baseUrl?: string;
};

/** Only a street with a door number or a crossing street is a place Georef can point at. */
const STREET_PLACES: ReadonlySet<LocationPrecision> = new Set(["address", "intersection", "street"]);

/**
 * Georef (datos.gob.ar), the main geocoder (docs/adr/0002): it normalizes Argentine addresses and
 * intersections against official street data. It is always given the locality and
 * the province, so it does not mistake a street of one town for its namesake in the next, nor the town for
 * its namesake in another province. A neighborhood or a bare locality is not its job,
 * nor a query it rejects: it answers `null`, and the fallback tries.
 */
export function georefGeocoder({ http, province, defaultLocality, baseUrl = API }: GeorefOptions): Geocoder {
  return {
    name: "georef",
    async locate({ locationText, locality, precision }) {
      if (!locationText || !STREET_PLACES.has(precision)) return null;
      const params = new URLSearchParams({
        direccion: addressText(locationText),
        localidad_censal: locality ?? defaultLocality,
        provincia: province,
        max: "1",
      });
      const response = await getUnlessRejected(http, `${baseUrl}/direcciones?${params}`);
      if (!response) return null;
      const [found] = (JSON.parse(response.body.toString("utf8")) as GeorefResponse).direcciones ?? [];
      const { lat, lon } = found?.ubicacion ?? {};
      if (!found || typeof lat !== "number" || typeof lon !== "number") return null;
      const reached: LocationPrecision =
        found.altura?.valor != null ? "address" : found.calle_cruce_1?.nombre ? "intersection" : "street";
      return { point: { longitude: lon, latitude: lat }, precision: reached };
    },
  };
}
