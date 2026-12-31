import type { DeduplicationSummary, GeocodingSummary } from "./incidents/index.ts";

/** What locating the Incidents and looking for duplicates did, as the CLI prints it. */
export const placementText = ({ geocoding, deduplication }: { geocoding: GeocodingSummary; deduplication: DeduplicationSummary }): string =>
  `Geocoded: ${geocoding.placed} placed, ${geocoding.unresolved} unresolved, ${geocoding.dismissed} dismissed, ` +
  `${geocoding.deferred} waiting for a geocoder that is down. ` +
  `Deduplicated: ${deduplication.compared} compared, ${deduplication.merged} merged, ` +
  `${deduplication.possibleDuplicates} possible duplicates.`;

/** Reads back, from all that `place` or `assess` printed, how many Incidents wait for a geocoder that is down. */
export function waitingForGeocoderFrom(output: string): number | undefined {
  const waiting = /^Geocoded: .*?(\d+) waiting for a geocoder that is down\./m.exec(output)?.[1];
  return waiting === undefined ? undefined : Number(waiting);
}
