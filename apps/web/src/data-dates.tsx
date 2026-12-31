import { formatRecentDay } from "./dates.ts";

type Props = {
  /** Up to which day the Incidents were searched; `null` when the export does not know it, `undefined` while it is not loaded. */
  scannedOn: string | null | undefined;
  /** The day the listings behind the prices were read; `undefined` while there are no prices. */
  readOn: string | undefined;
  /** The visitor's day, which tells whether a date needs its year. */
  today: string;
};

/** How recent the data on the map is. A date that is not known is left out, and with none there is nothing. */
export function DataDates({ scannedOn, readOn, today }: Props) {
  const dates = [scannedOn && `Hechos al ${formatRecentDay(scannedOn, today)}`, readOn && `Precios al ${formatRecentDay(readOn, today)}`].filter(Boolean);
  if (dates.length === 0) return null;
  return (
    // A line of its own in the phone's bar. Lying down, the Layer selector goes before it, to stay on the line of the name.
    <p className="-mt-1.5 basis-full text-label text-shell-muted tabular-nums small-lying:order-last max-desktop:beside:order-last desktop:mt-1">{dates.join(" · ")}</p>
  );
}
