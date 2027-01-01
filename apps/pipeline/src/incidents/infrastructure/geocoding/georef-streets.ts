import { getUnlessRejected, type HttpClient } from "../../../http/http-client.ts";
import { certainCityOf, type City, samePlaceName } from "../../domain/locality.ts";
import type { GeocodedPlace } from "../../domain/placement.ts";
import type { Geocoder } from "../../domain/ports.ts";
import { metersBetween } from "./distance.ts";
import { GEOREF_API, type GeorefAddress, STREET_PLACES } from "./georef.ts";
import { type AskedStreet, exactPlaces, mayBeNamesake, streetMatch } from "./place-text.ts";

type ListedStreet = { nombre: string; localidad_censal: { nombre: string | null } | null };
type Answer = { total?: number; calles?: ListedStreet[]; direcciones?: GeorefAddress[] };

export type GeorefStreetsOptions = {
  http: HttpClient;
  /** The province the urban area lies in. */
  province: string;
  /** The urban area's cities, the only ones it looks in, each with the names its notes give to streets that Georef names otherwise. */
  cities: City[];
  baseUrl?: string;
};

/** The streets that Georef lists for a name, by its own names: those that have it whole, then those that only share it in part. */
type Candidates = { whole: string[]; part: string[] };

/** Both roadways of an avenue cross a street at a point each: farther apart than this they are two places. */
const SAME_CORNER_METERS = 300;

/** More pairs than these only come from a name too common to tell which street it is. */
const MAX_CORNERS = 9;

const isPassage = (name: string) => /^PJE /.test(name);

/** The name as an address asks for it: the "y" of "AV LOPEZ Y PLANES" would read as the one between two streets. */
const asAsked = (name: string) => name.replace(/ Y /g, " ");

/**
 * Georef asked by its own name for the street, for a place that it does not find as the Publication words it: it finds
 * nothing for "avenida Gorriti", a street it lists as "GORRITI", nor for "Pedro Díaz Colodrero", its "COLODRERO". It also
 * reads the address that a text gives after the name of the place: "Comisaría 3, Balcarce 1358".
 *
 * Only a door or a corner is a place here, never the street alone, and only when exactly one of the streets that the name
 * may mean has it: with two, or with none, it answers `null`. Only letters that sound alike may differ in a name, and it may
 * be a part of the other (see `streetMatch`), but for a door not when it may be another person's (see `mayBeNamesake`): that
 * one only leaves the others in doubt. A passage is taken when the text says so, or when it alone has the whole name; a
 * street is never taken for a passage, nor for another street of that whole name which has no such door. It looks only in
 * the city that the locality names for sure.
 */
export function georefStreetGeocoder({ http, province, cities, baseUrl = GEOREF_API }: GeorefStreetsOptions): Geocoder {
  async function ask(resource: string, params: Record<string, string>): Promise<Answer> {
    const response = await getUnlessRejected(http, `${baseUrl}/${resource}?${new URLSearchParams(params)}`);
    return response ? (JSON.parse(response.body.toString("utf8")) as Answer) : {};
  }

  async function streetsNamed({ name, isPassage: asksPassage }: AskedStreet, city: City): Promise<Candidates> {
    const known = city.streets?.find(({ names }) => names.some((other) => samePlaceName(other, name)));
    if (known) return { whole: known.georefNames, part: [] };
    // The last word finds the streets that Georef lists by the surname alone.
    const searches = new Set([name, name.split(" ").at(-1)!]);
    for (const nombre of searches) {
      const { calles = [], total = 0 } = await ask("calles", { nombre, localidad_censal: city.name, provincia: province, max: "20" });
      // With streets left out, the one found may not be the only one of that name.
      if (total > calles.length) return { whole: [], part: [] };
      const names = [...new Set(calles.filter((street) => samePlaceName(street.localidad_censal?.nombre ?? "", city.name)).map((street) => street.nombre))];
      const whole = names.filter((other) => streetMatch(name, other) === "whole");
      const part = names.filter((other) => streetMatch(name, other) === "part");
      const isStreet = (other: string) => !isPassage(other);
      if (asksPassage) {
        if ([...whole, ...part].some(isPassage)) return { whole: whole.filter(isPassage), part: part.filter(isPassage) };
      } else if ([...whole, ...part].some(isStreet)) {
        return { whole: whole.filter(isStreet), part: part.filter(isStreet) };
      } else if (whole.length > 0) {
        // Not said to be a passage, so it is one only if it has the very name: "Estanislao del Campo" is not "PJE DEL CAMPO".
        return { whole, part: [] };
      }
    }
    return { whole: [], part: [] };
  }

  /** Where the address is, of those that Georef answers the ones on those very streets, or `null` when it is nowhere or in two places. */
  async function find(direccion: string, city: City, isAsked: (address: GeorefAddress) => boolean): Promise<GeocodedPlace["point"] | null> {
    const { direcciones = [] } = await ask("direcciones", { direccion, localidad_censal: city.name, provincia: province, max: "10" });
    const [point, ...others] = direcciones.flatMap((address) => {
      const { lat, lon } = address.ubicacion ?? {};
      const isInCity = samePlaceName(address.localidad_censal?.nombre ?? "", city.name);
      return isInCity && isAsked(address) && typeof lat === "number" && typeof lon === "number" ? [{ longitude: lon, latitude: lat }] : [];
    });
    if (!point) return null;
    return others.every((other) => metersBetween(point, other) <= SAME_CORNER_METERS) ? point : null;
  }

  async function door(street: AskedStreet, number: string, city: City): Promise<GeocodedPlace | null> {
    const { whole, part } = await streetsNamed(street, city);
    const found: { name: string; point: GeocodedPlace["point"] }[] = [];
    for (const name of whole.length > 0 ? whole : part) {
      const point = await find(`${asAsked(name)} ${number}`, city, ({ calle, altura }) => calle?.nombre === name && altura?.valor === Number(number));
      if (point) found.push({ name, point });
    }
    const [only, ...others] = found;
    // A namesake's door is no answer, but it still leaves in doubt the door of another street.
    if (!only || others.length > 0 || (whole.length === 0 && mayBeNamesake(street.name, only.name))) return null;
    return { point: only.point, precision: "address" };
  }

  async function corner(streets: [AskedStreet, AskedStreet], city: City): Promise<GeocodedPlace | null> {
    const one = await streetsNamed(streets[0], city);
    const other = await streetsNamed(streets[1], city);
    const pairsOf = (first: string[], second: string[]) => first.flatMap((a) => second.filter((b) => b !== a).map((b): [string, string] => [a, b]));
    // A crossing tells which street it is, so one that only shares the name counts when none that has it whole is there.
    const wholePairs = pairsOf(one.whole, other.whole);
    const otherPairs = pairsOf([...one.whole, ...one.part], [...other.whole, ...other.part]).filter(([a, b]) => !wholePairs.some(([c, d]) => a === c && b === d));
    for (const pairs of [wholePairs, otherPairs]) {
      if (pairs.length > MAX_CORNERS) return null;
      const found: GeocodedPlace["point"][] = [];
      for (const [a, b] of pairs) {
        const isCorner = ({ calle, calle_cruce_1: crossing }: GeorefAddress) =>
          (calle?.nombre === a && crossing?.nombre === b) || (calle?.nombre === b && crossing?.nombre === a);
        // Georef does not find "MITRE y REG 12 DE INFANTERIA", but it does the other way round.
        const point = (await find(`${asAsked(a)} y ${asAsked(b)}`, city, isCorner)) ?? (await find(`${asAsked(b)} y ${asAsked(a)}`, city, isCorner));
        if (point) found.push(point);
      }
      if (found.length > 0) return found.length === 1 ? { point: found[0]!, precision: "intersection" } : null;
    }
    return null;
  }

  return {
    name: "georef-streets",
    async locate({ locationText, neighborhood, locality, precision }) {
      const city = locality === null ? null : certainCityOf(cities, locality);
      if (!city || !locationText || !STREET_PLACES.has(precision)) return null;
      for (const place of exactPlaces(locationText, neighborhood)) {
        const found = "number" in place ? await door(place.street, place.number, city) : await corner(place.corner, city);
        if (found) return found;
      }
      return null;
    },
  };
}
