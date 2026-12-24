/** A city of the urban area with what a Publication may give as the town (see `UrbanArea`). */
export type City = { name: string; districts: string[]; neighborhoods: string[] };

/** Lower case, with no accents: how place names are compared. */
export const normalizePlaceName = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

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

const cityNamed = (cities: City[], name: string) =>
  cities.find((city) => [city.name, ...city.districts, ...city.neighborhoods].some((part) => samePlaceName(part, name)));

/**
 * The city of the urban area that `locality` names, by its own name or by one of its districts or neighborhoods, or
 * `null` when it names none or qualifies it with a place elsewhere: "Abasto" is a neighborhood of Santa Fe, "Abasto,
 * La Plata" is not.
 */
export function cityOf(cities: City[], locality: string): City | null {
  const [first, ...qualifiers] = localityNames(locality);
  const city = first === undefined ? undefined : cityNamed(cities, first);
  if (!city) return null;
  // "Santo Tomé, Santa Fe": the city that also names the province says nothing against the first name.
  const fits = (name: string) => cityNamed(cities, name) === city || cities.some((other) => samePlaceName(other.name, name));
  return qualifiers.every(fits) ? city : null;
}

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
  const city = cityOf(cities, a);
  return city !== null && city === cityOf(cities, b);
}
