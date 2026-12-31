import type { Listing, MalformedListing } from "../domain/listings.ts";

/** A listing left out for its placeholder price, with only what tells whether it was right to. */
export type PlaceholderListing = Pick<Listing, "price" | "propertyType"> & { coveredM2: number };

/** What was done with each listing of a reading. */
export type HousingCostReport = {
  read: number;
  counted: { house: number; apartment: number };
  /** The well-formed ones that do not count, each under the first of these reasons it meets. */
  leftOut: { notDwelling: number; notInUsd: number; withoutCoveredArea: number; placeholderPrice: number; impossiblePrice: number; outsideArea: number; repeated: number };
  /** Each of those that `placeholderPrice` counts. */
  placeholders: PlaceholderListing[];
  malformed: MalformedListing[];
};

/** How many malformed rows are told one by one. */
const MAX_LISTED = 20;

const REASONS: Record<keyof HousingCostReport["leftOut"], string> = {
  notDwelling: "not a dwelling",
  notInUsd: "not in USD",
  withoutCoveredArea: "without a covered area",
  placeholderPrice: "with a placeholder price",
  impossiblePrice: "with an impossible price per m²",
  outsideArea: "outside the urban area",
  repeated: "repeated",
};

export function malformedText(malformed: MalformedListing[]): string {
  const lines = [`Malformed: ${malformed.length}`, ...malformed.slice(0, MAX_LISTED).map(({ row, reason }) => `  row ${row}: ${reason}`)];
  if (malformed.length > MAX_LISTED) lines.push(`  and ${malformed.length - MAX_LISTED} more`);
  return lines.join("\n");
}

/** All of them, however many: a real price among them would only be found here. */
const placeholdersText = (placeholders: PlaceholderListing[]): string =>
  [`With a placeholder price: ${placeholders.length}`, ...placeholders.map(({ price, coveredM2, propertyType }) => `  USD ${price}, ${coveredM2} m², ${propertyType}`)].join("\n");

/** What was done with the listings, for the terminal. */
export function housingCostReportText({ read, counted, leftOut, placeholders, malformed }: HousingCostReport): string {
  const reasons = (Object.keys(REASONS) as (keyof typeof REASONS)[]).filter((reason) => leftOut[reason] > 0).map((reason) => `${leftOut[reason]} ${REASONS[reason]}`);
  const lines = [`Read ${read} listings: ${counted.house + counted.apartment} count, ${counted.house} houses and ${counted.apartment} apartments.`];
  if (reasons.length > 0) lines.push(`Left out: ${reasons.join(", ")}.`);
  if (placeholders.length > 0) lines.push(placeholdersText(placeholders));
  if (malformed.length > 0) lines.push(malformedText(malformed));
  return lines.join("\n");
}
