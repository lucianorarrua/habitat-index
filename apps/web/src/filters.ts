import { type CrimeType, EXPORT_WINDOW_MONTHS, type ExportedIncident, isWithinMonths } from "@habitat/shared";
import { ALL_CRIME_TYPES } from "./crime-groups.ts";

/**
 * Months back from the export, not from today: the map shows the last export, not real time. The longest one
 * is all the export covers.
 */
export const PERIODS = [3, 12, EXPORT_WINDOW_MONTHS] as const;
export type Period = (typeof PERIODS)[number];

export type Filters = { period: Period; types: ReadonlySet<CrimeType> };

export const DEFAULT_FILTERS: Filters = { period: 12, types: ALL_CRIME_TYPES };

/** The period as a count names it. Its last day is the one the data was exported, which the panel shows. */
export const periodText = ({ period }: Filters): string => `últimos ${period} meses`;

/** Whether some type of crime is left out, so that a count no longer speaks of all of them. */
export const leavesTypesOut = ({ types }: Filters): boolean => types.size < ALL_CRIME_TYPES.size;

/** Whether resetting the filters would change nothing. */
export const areDefault = (filters: Filters): boolean => filters.period === DEFAULT_FILTERS.period && !leavesTypesOut(filters);

export function inPeriod(incidents: ExportedIncident[], generatedAt: string, period: Period): ExportedIncident[] {
  return incidents.filter(({ occurredOn }) => isWithinMonths(occurredOn, generatedAt, period));
}

/** The filters' types with some of them turned on or off. */
export function withTypes(filters: Filters, types: readonly CrimeType[], on: boolean): Filters {
  const next = new Set(filters.types);
  for (const type of types) {
    if (on) next.add(type);
    else next.delete(type);
  }
  return { ...filters, types: next };
}
