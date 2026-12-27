import type { MalformedListing } from "../domain/listings.ts";

/** What was done with each listing of a reading. */
export type HousingCostReport = {
  read: number;
  counted: { house: number; apartment: number };
  /** The well-formed ones that do not count, each under the first of these reasons it meets. */
  leftOut: { notDwelling: number; notInUsd: number; withoutCoveredArea: number; impossiblePrice: number; outsideArea: number; repeated: number };
  malformed: MalformedListing[];
};

/** How many malformed rows are told one by one. */
const MAX_LISTED = 20;

const REASONS: Record<keyof HousingCostReport["leftOut"], string> = {
  notDwelling: "not a dwelling",
  notInUsd: "not in USD",
  withoutCoveredArea: "without a covered area",
  impossiblePrice: "with an impossible price per m²",
  outsideArea: "outside the urban area",
  repeated: "repeated",
};

export function malformedText(malformed: MalformedListing[]): string {
  const lines = [`Malformed: ${malformed.length}`, ...malformed.slice(0, MAX_LISTED).map(({ row, reason }) => `  row ${row}: ${reason}`)];
  if (malformed.length > MAX_LISTED) lines.push(`  and ${malformed.length - MAX_LISTED} more`);
  return lines.join("\n");
}

/** What was done with the listings, for the terminal. */
export function housingCostReportText({ read, counted, leftOut, malformed }: HousingCostReport): string {
  const reasons = (Object.keys(REASONS) as (keyof typeof REASONS)[]).filter((reason) => leftOut[reason] > 0).map((reason) => `${leftOut[reason]} ${REASONS[reason]}`);
  const lines = [`Read ${read} listings: ${counted.house + counted.apartment} count, ${counted.house} houses and ${counted.apartment} apartments.`];
  if (reasons.length > 0) lines.push(`Left out: ${reasons.join(", ")}.`);
  if (malformed.length > 0) lines.push(malformedText(malformed));
  return lines.join("\n");
}
