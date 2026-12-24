/** "2026-12-01" as "1/12/2026", the way dates read in Argentina. */
export function formatDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date}/${month}/${year}`;
}
