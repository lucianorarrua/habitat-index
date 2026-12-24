import { getUnlessRejected, type HttpClient } from "../../../http/http-client.ts";
import type { GeocodedPlace } from "../../domain/placement.ts";
import { certainCityOf, type City, cityOf, isWordedAsNeighborhood, localityNames, neighborhoodName, samePlaceName } from "../../domain/locality.ts";
import type { Geocoder } from "../../domain/ports.ts";
import { GEOREF_API, officialName } from "./georef.ts";

type Named = { nombre: string; centroide: { lat: number | null; lon: number | null } | null };
type Answer = Partial<Record<"provincias" | "localidades" | "asentamientos", Named[]>>;

export type GeorefTownsOptions = {
  http: HttpClient;
  /** The province the urban area lies in. */
  province: string;
  cities: City[];
  baseUrl?: string;
};

/**
 * Georef's list of provinces and towns, the last geocoder asked: it says no more than where the locality is, so that an
 * Incident nobody could place is seen to lie outside the urban area. It answers `null`, which leaves the Incident to a
 * reviewer, when there is a doubt: the Publication names no locality, or one that is also a part of the urban area's
 * cities ("Abasto" is a neighborhood of Santa Fe and a town of La Plata), one said to be a neighborhood ("barrio Las Heras")
 * or to lie in one of those cities ("Villa Adelina, Santo Tomé"), or the Incident's own neighborhood, or Georef lists no
 * place by that very name.
 */
export function georefTownGeocoder({ http, province, cities, baseUrl = GEOREF_API }: GeorefTownsOptions): Geocoder {
  /** Names already looked up; a failed lookup is not kept, so it is asked again. */
  const known = new Map<string, GeocodedPlace | null>();

  async function list(resource: keyof Answer, name: string, within?: string): Promise<GeocodedPlace | null> {
    const params = new URLSearchParams({ nombre: name, exacto: "true", ...(within ? { provincia: within } : {}), campos: "nombre,centroide", max: "10" });
    const response = await getUnlessRejected(http, `${baseUrl}/${resource}?${params}`);
    const found = response ? ((JSON.parse(response.body.toString("utf8")) as Answer)[resource] ?? []) : [];
    for (const { nombre, centroide } of found) {
      if (!samePlaceName(nombre, name) || typeof centroide?.lat !== "number" || typeof centroide.lon !== "number") continue;
      return { point: { longitude: centroide.lon, latitude: centroide.lat }, precision: "none" };
    }
    return null;
  }

  async function lookUp(name: string, ofTheProvince: boolean): Promise<GeocodedPlace | null> {
    const key = `${name}|${ofTheProvince}`;
    const answer = known.get(key);
    if (answer !== undefined) return answer;
    const asked = samePlaceName(name, "Buenos Aires") ? name : officialName(name);
    const place =
      (ofTheProvince ? null : await list("provincias", asked)) ??
      (await list("localidades", asked, ofTheProvince ? province : undefined)) ??
      // Smaller places, only in the province: elsewhere their names repeat too much to tell anything.
      (await list("asentamientos", asked, province));
    known.set(key, place);
    return place;
  }

  return {
    name: "georef-towns",
    async locate({ locality, neighborhood }) {
      if (!locality || cityOf(cities, locality)) return null;
      if (isWordedAsNeighborhood(locality)) return null;
      const all = localityNames(locality);
      // "Rosario, Santa Fe" ends in the province, but "Villa Adelina, ciudad de Santa Fe" in the city of that name.
      const inProvince = all.length > 1 && samePlaceName(all.at(-1)!, province) && !/ciudad\s+de\s+[^,()]+\)?\s*$/i.test(locality);
      const names = inProvince ? all.slice(0, -1) : all;
      if (names.slice(1).some((name) => certainCityOf(cities, name))) return null;
      if (neighborhood && names.length === 1 && neighborhoodName(neighborhood) === neighborhoodName(names[0]!)) return null;
      // The broadest first: "Virreyes, San Fernando, Buenos Aires" is told by its province.
      for (const name of names.toReversed()) {
        if (cityOf(cities, name)) continue;
        const place = await lookUp(name, inProvince);
        if (place) return place;
      }
      return null;
    },
  };
}
