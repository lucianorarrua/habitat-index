import type { Point } from "@habitat/shared";

const METERS_PER_DEGREE = 111_000;

/** The distance between two points of a city, close enough to tell whether they are one place. */
export const metersBetween = (a: Point, b: Point): number =>
  Math.hypot((b.longitude - a.longitude) * Math.cos((a.latitude * Math.PI) / 180), b.latitude - a.latitude) * METERS_PER_DEGREE;
