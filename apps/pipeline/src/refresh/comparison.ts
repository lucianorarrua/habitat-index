import { z } from "zod";

/** The exported files that are compared, as the web serves them; `undefined` when there is no such file. */
export type ExportedFiles = { incidents?: string; security?: string; prices?: string };

/** What is read of them is as little as possible, so that files published in an earlier format can still be compared. */
const incidentsFile = z.object({ scannedOn: z.iso.date().nullish(), incidents: z.array(z.object({ id: z.string() })) });
const securityFile = z.object({ cells: z.array(z.object({ h3: z.string(), band: z.number().nullable() })) });
const pricesFile = z.object({
  readOn: z.iso.date().nullish(),
  byDwellingType: z.object({ all: z.object({ cells: z.array(z.object({ h3: z.string(), medianUsdPerM2: z.number().nullable() })) }) }),
});

/** What the map says: its Incidents, and the Band or the price of each Cell that has one. */
export type MapContent = {
  scannedOn?: string | null;
  incidents: Set<string>;
  bands: Map<string, number>;
  prices?: { readOn?: string | null; byCell: Map<string, number> };
};

/** Reads the exported files, or fails when they are in a format it cannot compare. */
export function mapContent({ incidents = "", security = "", prices }: ExportedFiles): MapContent {
  const { scannedOn, incidents: list } = incidentsFile.parse(JSON.parse(incidents));
  const known = (cells: [string, number | null][]) => new Map(cells.filter((cell): cell is [string, number] => cell[1] !== null));
  const layer = prices === undefined ? undefined : pricesFile.parse(JSON.parse(prices));
  return {
    scannedOn,
    incidents: new Set(list.map(({ id }) => id)),
    bands: known(securityFile.parse(JSON.parse(security)).cells.map(({ h3, band }) => [h3, band])),
    prices: layer && { readOn: layer.readOn, byCell: known(layer.byDwellingType.all.cells.map(({ h3, medianUsdPerM2 }) => [h3, medianUsdPerM2])) },
  };
}

/** Of the first, how many are not in the second. */
const missingFrom = (some: Iterable<string>, others: { has: (key: string) => boolean }) => [...some].filter((key) => !others.has(key)).length;

/** How many Cells have another value, or have it only in one of the two. */
const changedCells = (before: Map<string, number>, after: Map<string, number>) =>
  [...new Set([...before.keys(), ...after.keys()])].filter((h3) => before.get(h3) !== after.get(h3)).length;

const day = (date: string | null | undefined) => date ?? "a day not known";

/** What would change in the published map, a line for the Incidents and one for each Layer. Without `published`, nothing is published yet. */
export function changesText(now: MapContent, published?: MapContent): string[] {
  const noPrices = new Map<string, number>();
  const prices = now.prices?.byCell ?? noPrices;
  if (!published) {
    return [
      `Incidents: ${now.incidents.size}, searched for up to ${day(now.scannedOn)}. Nothing is published yet to compare with.`,
      `Security Layer: ${now.bands.size} Cells with a Band.`,
      now.prices ? `Prices: ${prices.size} Cells, read on ${day(now.prices.readOn)}.` : "Prices: none.",
    ];
  }
  const before = published.prices?.byCell ?? noPrices;
  const readOn = `read on ${day(now.prices?.readOn)}${published.prices ? ` (published: ${day(published.prices.readOn)})` : ""}`;
  return [
    `Incidents: ${now.incidents.size} (published: ${published.incidents.size}), ${missingFrom(now.incidents, published.incidents)} new and ${missingFrom(published.incidents, now.incidents)} gone. ` +
      `Searched for up to ${day(now.scannedOn)} (published: ${day(published.scannedOn)}).`,
    `Security Layer: ${now.bands.size} Cells with a Band (published: ${published.bands.size}), ${changedCells(published.bands, now.bands)} changed.`,
    now.prices || published.prices
      ? `Prices: ${prices.size} Cells (published: ${before.size}), ${changedCells(before, prices)} changed${now.prices ? `, ${readOn}` : ""}.`
      : "Prices: none, and none published.",
  ];
}

/** Whether there are over 10 % fewer. */
const farFewer = (now: number, published: number) => now * 10 < published * 9;

/** Whether both dates are known and the first is earlier. */
const isOlder = (now: string | null | undefined, published: string | null | undefined) => Boolean(now && published && now < published);

/** What looks wrong next to what is published, so that nobody publishes it without looking. */
export function oddities(now: MapContent, published?: MapContent): string[] {
  if (!published) return [];
  const [prices, before] = [now.prices?.byCell.size ?? 0, published.prices?.byCell.size ?? 0];
  return [
    ...(farFewer(now.incidents.size, published.incidents.size) ? [`Over 10 % fewer Incidents than published: ${now.incidents.size} instead of ${published.incidents.size}.`] : []),
    ...(farFewer(prices, before) ? [`Over 10 % fewer Cells with a price than published: ${prices} instead of ${before}.`] : []),
    ...(isOlder(now.scannedOn, published.scannedOn) ? [`The Incidents are older than the published ones: searched for up to ${now.scannedOn}, not ${published.scannedOn}.`] : []),
    ...(isOlder(now.prices?.readOn, published.prices?.readOn) ? [`The prices are older than the published ones: read on ${now.prices!.readOn}, not ${published.prices!.readOn}.`] : []),
  ];
}
