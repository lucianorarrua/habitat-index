/** "2026-12-01" as "1/12/2026", the way dates read in Argentina. */
export function formatDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date}/${month}/${year}`;
}

const shortMonth = new Intl.DateTimeFormat("es-AR", { month: "short", timeZone: "UTC" });

/** "2026-12-31" as "31 dic", with its year when it is not that of `today`; its parts never go on different lines. */
export function formatRecentDay(day: string, today: string): string {
  const [year, , date] = day.split("-") as [string, string, string];
  const parts = [Number(date), shortMonth.format(new Date(`${day}T00:00:00Z`))];
  return [...parts, ...(today.startsWith(year) ? [] : [year])].join("\u00a0");
}

const monthOfYear = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" });

/** "2026-12" as "diciembre de 2026". */
export const formatMonth = (month: string): string => monthOfYear.format(new Date(`${month}-01T00:00:00Z`));
