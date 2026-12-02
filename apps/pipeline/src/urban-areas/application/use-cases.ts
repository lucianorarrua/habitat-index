import type { Point } from "@habitat/shared";
import type { UrbanArea } from "../domain/urban-area.ts";
import type { UrbanAreaRepository } from "../domain/ports.ts";

/** Loads or replaces an urban area's polygon. */
export const loadUrbanArea = (repo: UrbanAreaRepository) => (urbanArea: UrbanArea) => repo.save(urbanArea);

/** A point belongs to the urban area when it falls inside its polygon; an unknown urban area contains nothing. */
export const isWithinUrbanArea = (repo: UrbanAreaRepository) => (slug: string, point: Point) =>
  repo.contains(slug, point);
