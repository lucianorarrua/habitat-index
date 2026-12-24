import { TIME_ZONE } from "./time-zone.ts";

/**
 * How many months back from its `generatedAt` an Incidents export covers. The web downloads the file whole,
 * so without a limit it would grow every day. It is also the web's longest period.
 */
export const EXPORT_WINDOW_MONTHS = 24;

/** The day, in Santa Fe, of an instant. */
export const dayOf = (instant: string): string => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date(instant));

/** The same day some months earlier; the month's last day when that month is shorter. */
function monthsBefore(day: string, months: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const lastDate = new Date(Date.UTC(year, month - months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 - months, Math.min(date, lastDate))).toISOString().slice(0, 10);
}

/**
 * Whether an Incident's day falls in the `months` before an export, the first day included. An approximate
 * date counts as the day it is stored with. The pipeline cuts the export and the web filters by period with
 * this same rule, so no exported Incident is hidden by the longest period.
 */
export const isWithinMonths = (occurredOn: string, generatedAt: string, months: number): boolean =>
  occurredOn >= monthsBefore(dayOf(generatedAt), months);

/**
 * An Incident's age at an export, in months: the whole ones by the calendar, as `isWithinMonths` counts them, plus
 * the part of the next one that has passed. A day after the export's counts as no age.
 */
export function ageInMonths(occurredOn: string, generatedAt: string): number {
  const today = dayOf(generatedAt);
  if (occurredOn >= today) return 0;
  let whole = 0;
  while (occurredOn <= monthsBefore(today, whole + 1)) whole += 1;
  const from = Date.parse(monthsBefore(today, whole));
  const to = Date.parse(monthsBefore(today, whole + 1));
  return whole + (from - Date.parse(occurredOn)) / (from - to);
}

/** How much an Incident of that age still counts (Peso por antigüedad), before any cutoff: 1 today, and half after every half-life. */
export const weightAtAge = (months: number, halfLifeMonths: number): number => 2 ** (-months / halfLifeMonths);
