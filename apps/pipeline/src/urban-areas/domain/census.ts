import type { MultiPolygon } from "./urban-area.ts";

/** A census tract (radio censal): its whole boundary, also where it leaves the urban area, and how many dwellings it has. */
export type CensusTract = { code: string; dwellings: number; geometry: MultiPolygon };

/**
 * Where the tracts come from: a short name to credit it with, the attribution text its licence requires, the
 * dataset's own version (not a date) and the sha256 of the file they were extracted from.
 */
export type CensusSource = { name: string; attribution: string; version: string; sha256: string };

/** The census tracts that touch an urban area, with their source. */
export type Census = { source: CensusSource; tracts: CensusTract[] };
