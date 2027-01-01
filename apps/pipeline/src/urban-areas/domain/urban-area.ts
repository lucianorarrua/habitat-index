import type { HousingCostParameters, Point, SecurityIndexParameters } from "@habitat/shared";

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
  /** What belongs to each of its cities. A town named otherwise is not known to be of the urban area. */
  cities: City[];
  /** Places the geocoders do not know, or put somewhere else. */
  places: KnownPlace[];
  /** How its security index is computed. */
  securityIndex: SecurityIndexParameters;
  /** How its housing cost index is computed. */
  housingCost: HousingCostParameters;
};

/**
 * A city of the urban area and what a Publication may give as the town in its place: its districts (and other names of
 * the city), which mean no other town, as Colastiné, and its neighborhoods, which may share their name with one.
 */
export type City = { name: string; districts: string[]; neighborhoods: string[]; streets?: KnownStreet[] };

/**
 * What a city's Publications call a street that Georef does not list by that name, and Georef's names for the streets it
 * may be: a bare "bulevar", in Santa Fe, is either of two.
 */
export type KnownStreet = { names: string[]; georefNames: string[] };

/** A place with a verified point: a landmark, a neighborhood, or the corner of two streets. */
export type KnownPlace = {
  kind: "landmark" | "neighborhood" | "corner";
  /** How Publications name it, any of them. */
  names: string[];
  /** The name of its city, one of the urban area's. */
  city: string;
  /** Another place its Publications also name, for one whose name alone means a different place: a corner's other street. */
  within?: string;
  /** Words that, next to its name, mean another place: the "viejo" hospital of that name. */
  except?: string[];
  /** Whether other towns have a place of that name, as a "Plaza España": it is this one only when the locality says so. */
  isCommonName?: boolean;
  point: Point;
};

/**
 * An urban area as it is loaded, without its polygon. `source` is null for a row loaded before the
 * source was recorded, until the urban area is loaded again.
 */
export type LoadedUrbanArea = { slug: string; name: string; source: UrbanAreaSource | null };
