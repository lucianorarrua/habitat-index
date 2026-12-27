import { GeocodingHalt } from "../../domain/ports.ts";

/** The tables that geocoding keeps its answers and its pace in are not in the database yet. */
export class GeocodingTablesMissing extends GeocodingHalt {}

/** Postgres's code for a table that does not exist. */
const UNDEFINED_TABLE = "42P01";

function isTableMissing(error: unknown): boolean {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if ("code" in cause && cause.code === UNDEFINED_TABLE) return true;
  }
  return false;
}

/** Waits for a query made while geocoding; its failure halts the geocoding, so that nobody takes it for a geocoder that is down. */
export async function haltingGeocoding<T>(query: PromiseLike<T>): Promise<T> {
  try {
    return await query;
  } catch (error) {
    if (isTableMissing(error)) {
      throw new GeocodingTablesMissing("The database lacks the tables that geocoding uses: back it up and run setup, which applies the migrations, then run this again.", { cause: error });
    }
    throw new GeocodingHalt("The database failed while geocoding.", { cause: error });
  }
}
