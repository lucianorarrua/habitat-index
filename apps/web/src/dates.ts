import { TIME_ZONE } from "@habitat/shared";

/** "2026-12-01" as "1/12/2026", the way dates read in Argentina. */
export function formatDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date}/${month}/${year}`;
}

/** The day, in Santa Fe, of an instant. */
export const dayOf = (instant: string): string => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date(instant));

/** The same day some months earlier; the month's last day when that month is shorter. */
export function monthsBefore(day: string, months: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const lastDate = new Date(Date.UTC(year, month - months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 - months, Math.min(date, lastDate))).toISOString().slice(0, 10);
}
