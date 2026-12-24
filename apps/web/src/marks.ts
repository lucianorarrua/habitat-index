import type { ExportedIncident } from "@habitat/shared";
import Supercluster from "supercluster";
import { type SeverityBand, severityBand, severityOf } from "./crime-groups.ts";

export type Bounds = [west: number, south: number, east: number, north: number];
export type BandCounts = Record<SeverityBand, number>;

/** What the map draws at one spot. */
export type Mark =
  /** The Incidents of one exact point: usually one, more when several happened at the same address. */
  | { kind: "place"; key: string; coordinates: [number, number]; incidents: ExportedIncident[] }
  /** Incidents of different points, too close to tell apart at this zoom. */
  | { kind: "cluster"; key: string; coordinates: [number, number]; count: number; bands: BandCounts; expansionZoom: number };

/** From this zoom on, a street's scale, only the Incidents of the same point stay together. */
const STREET_ZOOM = 16;

/** Wide enough for the largest cluster mark (50px) and the gap to its neighbour. */
const CLUSTER_RADIUS = 64;

/** Identifies an exact point, so that Incidents geocoded to the same address share one mark. */
export const placeKey = ({ coordinates }: ExportedIncident): string => coordinates.join(",");

/** An Incident and those that share its exact point, the gravest first and then the latest. */
export const samePlace = (incidents: ExportedIncident[], incident: ExportedIncident): ExportedIncident[] =>
  incidents.filter((other) => placeKey(other) === placeKey(incident)).sort(gravestFirst);

const gravestFirst = (a: ExportedIncident, b: ExportedIncident): number =>
  severityOf(b.crimeType) - severityOf(a.crimeType) || b.occurredOn.localeCompare(a.occurredOn);

type Place = { key: string; count: number } & BandCounts;

export const countBands = (incidents: ExportedIncident[]): BandCounts => {
  const bands: BandCounts = { low: 0, mid: 0, high: 0 };
  for (const incident of incidents) {
    const band = severityBand(incident.crimeType);
    if (band) bands[band]++;
  }
  return bands;
};

/** Groups the Incidents by exact point and answers which marks to draw for a view of the map. */
export function markIndex(incidents: ExportedIncident[]): (bounds: Bounds, zoom: number) => Mark[] {
  const places = new Map<string, ExportedIncident[]>();
  for (const incident of incidents) {
    const key = placeKey(incident);
    const place = places.get(key);
    if (place) place.push(incident);
    else places.set(key, [incident]);
  }
  // The first one gives the mark its place in the stack and opens first.
  for (const place of places.values()) place.sort(gravestFirst);

  const index = new Supercluster<Place, Omit<Place, "key">>({
    radius: CLUSTER_RADIUS,
    extent: 512,
    maxZoom: STREET_ZOOM - 1,
    map: ({ count, low, mid, high }) => ({ count, low, mid, high }),
    reduce: (total, place) => {
      total.count += place.count;
      total.low += place.low;
      total.mid += place.mid;
      total.high += place.high;
    },
  });
  index.load(
    [...places].map(([key, incidentsHere]) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: incidentsHere[0]!.coordinates },
      properties: { key, count: incidentsHere.length, ...countBands(incidentsHere) },
    })),
  );

  return (bounds, zoom) =>
    index.getClusters(bounds, Math.floor(zoom)).map((feature): Mark => {
      const coordinates = feature.geometry.coordinates as [number, number];
      const { properties } = feature;
      if ("cluster_id" in properties) {
        const { cluster_id: id, count, low, mid, high } = properties;
        return { kind: "cluster", key: `cluster:${id}`, coordinates, count, bands: { low, mid, high }, expansionZoom: index.getClusterExpansionZoom(id) };
      }
      return { kind: "place", key: properties.key, coordinates, incidents: places.get(properties.key)! };
    });
}
