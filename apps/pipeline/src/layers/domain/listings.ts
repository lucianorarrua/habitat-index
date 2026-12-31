import type { ListingSource, Point } from "@habitat/shared";

/**
 * What a listing (Aviso) sells. The index counts a `ph` (a home that shares its lot) as an apartment, and nothing that is
 * not a dwelling, as a lot or a garage.
 */
export const PROPERTY_TYPES = ["house", "apartment", "ph", "other"] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

/** A property for sale, with only what the index needs of it. */
export type Listing = {
  propertyType: PropertyType;
  /** The asking price, in `currency`, an ISO 4217 code. */
  price: number;
  currency: string;
  /** `null` when the listing does not tell it. */
  coveredM2: number | null;
  /** Where it is, as close as its source tells. */
  location: Point;
};

/**
 * Whether a price was typed only to fill the field: nothing but ones, three or more, or exactly 123456 or 1234567.
 * Others that look alike, as 99999 or 222222, may be what is really asked, so they are not (ADR 0007).
 */
export const isPlaceholderPrice = (price: number): boolean => /^(1{3,}|1234567?)$/.test(String(price));

/** A row of a reading that is not a listing: its number, from 1, and what is wrong with it. */
export type MalformedListing = { row: number; reason: string };

/** The listings that were active on a day. */
export type ListingReading = {
  source: ListingSource;
  /** The day they were read, in Santa Fe. */
  readOn: string;
  /** How many listings the source says there are for what was read, if known. */
  expectedCount?: number | undefined;
  listings: Listing[];
  malformed: MalformedListing[];
};

/** The reading cannot be used, whole: the Layer exported before stays as it was. */
export class UnusableListings extends Error {}
