import { getUnlessRejected, type HttpClient } from "../../../http/http-client.ts";
import type { LocationPrecision } from "../../domain/extraction.ts";
import type { GeocodedPlace } from "../../domain/placement.ts";
import type { Geocoder } from "../../domain/ports.ts";
import { type City, cityOf, samePlaceName } from "../../domain/locality.ts";
import { addressTexts, sameStreet, streetsOfCorner } from "./place-text.ts";

export const GEOREF_API = "https://apis.datos.gob.ar/georef/api";

type Street = { nombre: string | null };
type GeorefAddress = {
  altura: { valor: number | null } | null;
  calle: Street | null;
  calle_cruce_1: Street | null;
  calle_cruce_2: Street | null;
  localidad_censal: { nombre: string | null } | null;
  /** Its schema allows a known address with no point, though no recorded answer has come so. */
  ubicacion: { lat: number | null; lon: number | null } | null;
};
type GeorefTown = {
  id: string;
  nombre: string;
  /** Its name is null for the City of Buenos Aires, which has none. */
  departamento: { nombre: string | null };
  provincia: { nombre: string };
};
/** Every resource answers how many matches it has in all, and lists them up to a maximum under its own name. */
type GeorefResponse = {
  total?: number;
  direcciones?: GeorefAddress[];
  /** The streets Georef read in an address asked, with no door number, in the order it answers them. */
  parametros?: { direccion?: { calles?: string[] } };
  localidades_censales?: GeorefTown[];
};

/**
 * The place that Georef's answer about an address gives on the streets asked, or `null`: it forgives typos, and finds
 * "Tobas" for "Tomás". `areas` are the neighborhood and the town that the Publication names, which are no street.
 */
function addressIn({ direcciones, parametros }: GeorefResponse, areas: string[]): GeocodedPlace | null {
  const [found] = direcciones ?? [];
  const { lat, lon } = found?.ubicacion ?? {};
  if (!found || typeof lat !== "number" || typeof lon !== "number") return null;
  const asked = parametros?.direccion?.calles ?? [];
  const isAsked = (street: Street | null, index: number) =>
    !street?.nombre || (asked[index] !== undefined && sameStreet(asked[index], street.nombre, areas));
  if (![found.calle, found.calle_cruce_1, found.calle_cruce_2].every(isAsked)) return null;
  const precision: LocationPrecision =
    found.altura?.valor != null ? "address" : found.calle_cruce_1?.nombre ? "intersection" : "street";
  return { point: { longitude: lon, latitude: lat }, precision };
}

/**
 * Whether Georef's answer has what was asked: an address, as `addressIn` reads it, though the request does not tell the
 * neighborhood; or, of any other resource, anything at all. Throws when it is no answer of Georef's.
 */
export function georefFound(url: string, body: Buffer): boolean {
  const answer = JSON.parse(body.toString("utf8")) as GeorefResponse;
  if (typeof answer.total !== "number") throw new Error("Georef's answer does not say how many matches it has.");
  const { pathname, searchParams } = new URL(url);
  if (!pathname.endsWith("/direcciones")) return answer.total > 0;
  const town = searchParams.get("localidad_censal");
  return addressIn(answer, town ? [town] : []) !== null;
}

export type GeorefOptions = {
  http: HttpClient;
  /** The province the urban area lies in: without it Georef finds a "Santo Tomé" in Corrientes. */
  province: string;
  /** The census locality asked when the Publication names none: the urban area's main city. */
  defaultLocality: string;
  /** The urban area's cities: what they include is never looked for in another province. */
  cities?: City[];
  /** Asks only for one street of a corner that was not found (see `streetsOfCorner`), a coarser answer than a known corner's. */
  only?: "streets of corners";
  baseUrl?: string;
};

/** Only a street with a door number or a crossing street is a place Georef can point at. */
const STREET_PLACES: ReadonlySet<LocationPrecision> = new Set(["address", "intersection", "street"]);

/** The country's capital: Georef only lists it by its official name, which no Publication uses. */
const BUENOS_AIRES_CITY = {
  officialName: "Ciudad Autónoma de Buenos Aires",
  commonNames: ["Buenos Aires", "Ciudad de Buenos Aires", "Capital Federal", "CABA"],
};

/** The name Georef lists a locality by. */
export const officialName = (locality: string) =>
  BUENOS_AIRES_CITY.commonNames.some((name) => samePlaceName(name, locality)) ? BUENOS_AIRES_CITY.officialName : locality;

/** A main town: it shares its name with the department or the province it lies in, as Córdoba and Paraná do. */
const isMainTown = ({ nombre, departamento, provincia }: GeorefTown) =>
  [departamento.nombre, provincia.nombre].some((name) => name !== null && samePlaceName(name, nombre));

/**
 * Georef (datos.gob.ar), the main geocoder (docs/adr/0002): it normalizes Argentine addresses and
 * intersections against official street data. It is always given the locality and
 * the province, so it does not mistake a street of one town for its namesake in the next, nor the town for
 * its namesake in another province. Only when the locality looks like a town of another province alone is the
 * street looked up there (see `townElsewhere`), so that the Incident is seen to lie outside the urban area.
 * An answer on another street is no answer: Georef forgives typos, and finds "Tobas" for "Tomás". A neighborhood or a
 * bare locality is not its job either, nor a query it rejects: it answers `null`, and the fallback tries.
 */
export function georefGeocoder({ http, province, defaultLocality, cities = [], only, baseUrl = GEOREF_API }: GeorefOptions): Geocoder {
  /** Towns already looked up, by the name asked: a failed lookup is not kept, so it is asked again. */
  const townsElsewhere = new Map<string, string | null>();

  async function ask(resource: string, params: Record<string, string>): Promise<GeorefResponse | null> {
    const response = await getUnlessRejected(http, `${baseUrl}/${resource}?${new URLSearchParams(params)}`);
    return response && (JSON.parse(response.body.toString("utf8")) as GeorefResponse);
  }

  /**
   * The id of the town of another province that `locality` names, or `null` when there is any sign it may not be, since
   * an Incident placed there is dismissed with no review. Nothing in the province may have a similar name
   * (Georef's search forgives typos and missing words), and exactly one main town elsewhere must have that
   * very name. Not finding it in the province is not enough: Georef does not list a city's districts, so
   * "Alto Verde", of Santa Fe, only shows up as small towns of Mendoza and Tucumán. The districts listed in
   * `cities` are not looked up at all; one missing there and named exactly as a main town elsewhere still gets
   * through: an accepted limit (docs/adr/0002).
   */
  async function findTownElsewhere(locality: string): Promise<string | null> {
    const inProvince = await ask("asentamientos", { nombre: locality, provincia: province, max: "1" });
    if (inProvince?.total !== 0) return null;
    const namesakes = await ask("localidades-censales", {
      nombre: locality,
      exacto: "true",
      campos: "nombre,departamento.nombre,provincia.nombre",
    });
    const towns = namesakes?.localidades_censales ?? [];
    // A list cut short may hide another main town.
    if (namesakes?.total !== towns.length || towns.some((town) => samePlaceName(town.provincia.nombre, province))) return null;
    const [town, ...others] = towns.filter(isMainTown);
    return town && others.length === 0 ? town.id : null;
  }

  async function townElsewhere(locality: string): Promise<string | null> {
    const name = officialName(locality);
    const known = townsElsewhere.get(name);
    if (known !== undefined) return known;
    if (cityOf(cities, locality)) return null;
    const town = await findTownElsewhere(name);
    townsElsewhere.set(name, town);
    return town;
  }

  return {
    name: "georef",
    async locate({ locationText, neighborhood, locality, precision }) {
      if (!locationText || !STREET_PLACES.has(precision)) return null;
      for (const direccion of only ? streetsOfCorner(locationText) : addressTexts(locationText)) {
        let answer = await ask("direcciones", { direccion, localidad_censal: locality ?? defaultLocality, provincia: province, max: "1" });
        if (answer?.total === 0 && locality && !samePlaceName(locality, defaultLocality)) {
          const town = await townElsewhere(locality);
          if (town) answer = await ask("direcciones", { direccion, localidad_censal: town, max: "1" });
        }
        const areas = [neighborhood, locality ?? defaultLocality].filter((area) => area !== null);
        const place = answer && addressIn(answer, areas);
        if (place) return place;
      }
      return null;
    },
  };
}
