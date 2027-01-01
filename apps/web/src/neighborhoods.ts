import { type ExportedIncident, isPrecise } from "@habitat/shared";

/** The word that says a name is a neighborhood's: "Barrio Sur" or "B° Sur", but not "Barriolandia". */
export const NEIGHBORHOOD_PREFIX = /^\s*(?:barrio(?!\p{L})|b\.?\s*[°º])\s*/iu;

const bareName = (name: string): string => name.replace(NEIGHBORHOOD_PREFIX, "").trim().replace(/\s+/g, " ");

const withoutAccents = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "");

/**
 * Identifies a neighborhood by its name, since it has no polygon: the same for "Barrio Candioti" and "candioti",
 * another for "Candioti Norte". Empty when the text names none.
 */
export const neighborhoodKey = (name: string | null): string => withoutAccents(bareName(name ?? "")).toLowerCase();

export type Neighborhood = {
  key: string;
  name: string;
  /** Those placed only by their street or their neighborhood, which the map cannot show, latest first. */
  withoutMark: ExportedIncident[];
  /** How many have a mark on the map. */
  withMark: number;
};

const collator = new Intl.Collator("es", { numeric: true, caseFirst: "upper" });

/** The key of the group of those that name no neighborhood, which no name has. */
export const UNNAMED_KEY = neighborhoodKey(null);

/** The spelling used the most, without the word "barrio"; among equals, the one with more accents. */
function displayName(spellings: string[]): string {
  const uses = new Map<string, number>();
  for (const spelling of spellings) uses.set(spelling, (uses.get(spelling) ?? 0) + 1);
  const accents = (text: string) => text.normalize("NFD").length - withoutAccents(text).length;
  const [name] = [...uses.keys()].sort((a, b) => uses.get(b)! - uses.get(a)! || accents(b) - accents(a) || collator.compare(a, b));
  return name!.charAt(0).toUpperCase() + name!.slice(1);
}

/**
 * Groups the Incidents that pass the filters by the neighborhood they name, in alphabetical order. Every neighborhood
 * of the export is there, even when the filters empty it, so that its name does not depend on them. `unnamed` is
 * one more group, apart, with the Incidents that name none.
 */
export function groupByNeighborhood(incidents: ExportedIncident[], filtered: ExportedIncident[]): { neighborhoods: Neighborhood[]; unnamed: Neighborhood } {
  const spellings = new Map<string, string[]>();
  for (const { neighborhood } of incidents) {
    const key = neighborhoodKey(neighborhood);
    if (key) spellings.set(key, [...(spellings.get(key) ?? []), bareName(neighborhood!)]);
  }
  const byKey = new Map<string, Neighborhood>([...spellings].map(([key, names]) => [key, { key, name: displayName(names), withoutMark: [], withMark: 0 }]));

  const unnamed: Neighborhood = { key: UNNAMED_KEY, name: "Sin barrio", withoutMark: [], withMark: 0 };
  for (const incident of filtered) {
    const neighborhood = byKey.get(neighborhoodKey(incident.neighborhood)) ?? unnamed;
    if (isPrecise(incident.geocodedPrecision)) neighborhood.withMark++;
    else neighborhood.withoutMark.push(incident);
  }
  const neighborhoods = [...byKey.values()].sort((a, b) => collator.compare(a.name, b.name));
  for (const { withoutMark } of [...neighborhoods, unnamed]) withoutMark.sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
  return { neighborhoods, unnamed };
}
