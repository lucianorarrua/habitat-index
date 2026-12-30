import { readFile } from "node:fs/promises";
import { LISTING_SOURCES } from "@habitat/shared";
import { z } from "zod";
import { type Listing, type MalformedListing, PROPERTY_TYPES, UnusableListings } from "../domain/listings.ts";
import type { ListingReader } from "../domain/ports.ts";

/** Version of the listings file, whose format is documented in docs/housing-listings-file.md. */
export const LISTINGS_FILE_VERSION = 1;

const fileSchema = z
  .object({
    version: z.literal(LISTINGS_FILE_VERSION),
    source: z.enum(LISTING_SOURCES),
    readOn: z.iso.date(),
    expectedCount: z.int().positive().optional(),
    // Each one is checked on its own, so that a malformed one does not take the others with it.
    listings: z.array(z.unknown()),
  })
  .refine(({ source, expectedCount }) => source !== "property_search" || expectedCount !== undefined, {
    path: ["expectedCount"],
    message: "it is required when the source is property_search, to tell whether the reading is complete",
  });

const listingSchema = z.object({
  propertyType: z.enum(PROPERTY_TYPES),
  price: z.number().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/, "it has to be an ISO 4217 code, as USD"),
  // Required even when it is not known: a source that stops telling it has changed.
  coveredM2: z.number().positive().nullable(),
  location: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
});

const reasonsOf = ({ issues }: z.ZodError): string => issues.map(({ path, message }) => [path.join("."), message].filter(Boolean).join(": ")).join("; ");

/** Reads the listings from a file on this machine. */
export function fileListingReader(file: string): ListingReader {
  const unusable = (reason: string, cause: unknown) => new UnusableListings(`The listings file ${file} cannot be used: ${reason}`, { cause });
  const parse = async (): Promise<unknown> => {
    const text = await readFile(file, "utf8").catch((cause: Error) => {
      throw unusable(cause.message, cause);
    });
    try {
      return JSON.parse(text);
    } catch (cause) {
      throw unusable("it is not a whole JSON document.", cause);
    }
  };

  return {
    async read() {
      const content = fileSchema.safeParse(await parse());
      if (!content.success) throw unusable(`${reasonsOf(content.error)}.`, content.error);
      const listings: Listing[] = [];
      const malformed: MalformedListing[] = [];
      for (const [i, row] of content.data.listings.entries()) {
        const { success, data, error } = listingSchema.safeParse(row);
        if (success) listings.push({ ...data, location: { longitude: data.location[0], latitude: data.location[1] } });
        else malformed.push({ row: i + 1, reason: reasonsOf(error) });
      }
      const { source, readOn, expectedCount } = content.data;
      return { source, readOn, expectedCount, listings, malformed };
    },
  };
}
