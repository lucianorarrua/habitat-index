/** [longitude, latitude] rings of a GeoJSON MultiPolygon. */
export type MultiPolygon = { type: "MultiPolygon"; coordinates: [number, number][][][] };

/**
 * Where an urban area's polygon comes from: a short name to credit it with, the attribution text its
 * licence requires, and the version of the data as an ISO date.
 */
export type UrbanAreaSource = { name: string; attribution: string; version: string };

/**
 * Area that works as a single city (Núcleo urbano), bounded by the legal boundary of the municipalities
 * it spans, not by the built-up area. A data point belongs to it when its coordinate falls inside the polygon.
 */
export type UrbanArea = {
  slug: string;
  name: string;
  polygon: MultiPolygon;
  source: UrbanAreaSource;
  /** The province it lies in, so a geocoder never answers a namesake town in another one. */
  province: string;
  /** The locality a geocoder is asked for when a Publication names none: its main city. */
  mainLocality: string;
};

/**
 * An urban area as it is loaded, without its polygon. `source` is null for a row loaded before the
 * source was recorded, until the urban area is loaded again.
 */
export type LoadedUrbanArea = { slug: string; name: string; source: UrbanAreaSource | null };
