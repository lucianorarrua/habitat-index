/** A city of the urban area with what a Publication may give as the town (see `UrbanArea`). */
export type City = { name: string; districts: string[]; neighborhoods: string[]; streets?: KnownStreet[] };

/** What Publications call a street, and Georef's names for the streets it may be. */
type KnownStreet = { names: string[]; georefNames: string[] };

/** Keeps the capitals, which tell a name from other words. */
export const withoutAccents = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Lower case, with no accents: how place names are compared. */
export const normalizePlaceName = (name: string) => withoutAccents(name).toLowerCase().trim();

/** Compares place names ignoring case and accents: "Santo Tomé" and "SANTO TOME" are the same town. */
export const samePlaceName = (a: string, b: string) => normalizePlaceName(a) === normalizePlaceName(b);

/** What introduces a town or a neighborhood without being part of its name. */
const KIND = /^(?:(?:la\s+)?(?:ciudad|localidad|provincia|distrito|partido|departamento)\s+de(?:l)?\s+|barrio\s+|b[°º]\s*)/i;

/** What introduces a neighborhood, in a normalized text: "barrio" or "B°". */
const NEIGHBORHOOD_KIND = /^(?:barrio(?:\s+|$)|b\.?\s*[°º]\s*)/;

/** A neighborhood's name alone: "barrio Chalet" and "B° Chalet" are "chalet". */
export const neighborhoodName = (neighborhood: string) => normalizePlaceName(neighborhood).replace(NEIGHBORHOOD_KIND, "");

/** Whether the text says that what it names is a neighborhood: "barrio Las Heras". */
export const isWordedAsNeighborhood = (text: string) => NEIGHBORHOOD_KIND.test(normalizePlaceName(text));

/** The names a locality is worded with, the finest first: "9 de Julio (Corrientes)" gives "9 de Julio" and "Corrientes". */
export const localityNames = (locality: string): string[] =>
  locality
    .split(/[,()]/)
    // The City of Buenos Aires keeps its whole name: "Buenos Aires" alone may be the province.
    .map((name) => (/^\s*ciudad de buenos aires\s*$/i.test(name) ? name : name.trim().replace(KIND, "")).trim())
    .filter((name) => name !== "" && !samePlaceName(name, "Argentina"));

const isPartOf = (city: City, name: string) => [city.name, ...city.districts, ...city.neighborhoods].some((part) => samePlaceName(part, name));

/**
 * The cities of the urban area that `locality` names, by their own name or by one of their districts or neighborhoods: both
 * for "Loyola", a neighborhood of each, but only one for "Loyola, Santo Tomé", and none when it names none or qualifies it
 * with a place elsewhere: "Abasto" is a neighborhood of Santa Fe, "Abasto, La Plata" is not.
 */
function citiesOf(cities: City[], locality: string): City[] {
  const [first, ...qualifiers] = localityNames(locality);
  if (first === undefined) return [];
  // "Santo Tomé, Santa Fe": the city that also names the province says nothing against the first name.
  const isCity = (name: string) => cities.some((city) => samePlaceName(city.name, name));
  const named = cities.filter((city) => isPartOf(city, first) && qualifiers.every((name) => isPartOf(city, name) || isCity(name)));
  const [qualified] = qualifiers.flatMap((name) => named.filter((city) => samePlaceName(city.name, name)));
  return qualified ? [qualified] : named;
}

/** The first of the cities that `locality` names (see `citiesOf`), or `null` when it names none. */
export const cityOf = (cities: City[], locality: string): City | null => citiesOf(cities, locality)[0] ?? null;

/**
 * The city `locality` names beyond doubt, by its name or a district's. A neighborhood given as the town ("San Lorenzo")
 * may be the town of that name elsewhere: enough not to rule the city out, but not to look for a place in it.
 */
export function certainCityOf(cities: City[], locality: string): City | null {
  const city = cityOf(cities, locality);
  const [first] = localityNames(locality);
  return city && [city.name, ...city.districts].some((name) => samePlaceName(name, first!)) ? city : null;
}

/** Whether two localities may be one town: the same name, or two names of one city. */
export function sameTown(cities: City[], a: string, b: string): boolean {
  if (samePlaceName(a, b)) return true;
  const others = citiesOf(cities, b);
  return citiesOf(cities, a).some((city) => others.includes(city));
}

/** Whether a city other than `cityName` has a district or a neighborhood by one of these names, as both have a "Loyola". */
export const isInAnotherCity = (cities: City[], cityName: string, names: string[]): boolean =>
  cities.some((city) => !samePlaceName(city.name, cityName) && names.some((name) => isPartOf(city, name)));
