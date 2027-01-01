/** Level of detail at which an Incident's place is known (Precisión de ubicación), finest first. */
export const LOCATION_PRECISIONS = ["address", "intersection", "street", "neighborhood", "none"] as const;
export type LocationPrecision = (typeof LOCATION_PRECISIONS)[number];

/**
 * An address or an intersection: precise enough for a marker on the map and for merging two reports
 * with no model asked. The centre of a street or a neighborhood is not the place.
 */
export const isPrecise = (precision: LocationPrecision | null | undefined): boolean =>
  precision === "address" || precision === "intersection";

/**
 * Whether an Incident lies at any point of its street though its place is known better: the note gives an address or an
 * intersection, but the geocoder only found the street.
 */
export const isAnywhereOnStreet = (given: LocationPrecision | null | undefined, geocoded: LocationPrecision | null | undefined): boolean =>
  geocoded === "street" && isPrecise(given);

/** How fine a precision is: higher is finer, `none` is 0. */
export const precisionRank = (precision: LocationPrecision | null | undefined): number =>
  precision ? LOCATION_PRECISIONS.length - 1 - LOCATION_PRECISIONS.indexOf(precision) : 0;
