import { GeocodingTablesMissing, IncidentMergedIntoItself, IncidentNotFound, IncidentWithoutDate, IncidentWithoutLocation, LlmHalt, UnconfirmedBatch } from "./incidents/index.ts";
import { CensusNotLoaded, InvalidLayerParameters, LayerAreaNotLoaded, UnusableListings } from "./layers/index.ts";

/** A command line the CLI cannot run as written: an unknown command or wrong arguments. */
export class UsageError extends Error {}

/** The errors an operator causes and can fix from their message alone, so no stack trace helps them. */
const EXPECTED = [UsageError, IncidentMergedIntoItself, IncidentNotFound, IncidentWithoutDate, IncidentWithoutLocation, LlmHalt, UnconfirmedBatch, InvalidLayerParameters, LayerAreaNotLoaded, CensusNotLoaded, UnusableListings, GeocodingTablesMissing];

/**
 * The message to print, alone, for an error the operator caused (see `EXPECTED`), or `undefined` for any
 * other error, which must surface with its stack trace. A stage wraps what stops it in its own error, so the
 * causes count too.
 */
export function expectedErrorMessage(error: unknown): string | undefined {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (EXPECTED.some((kind) => cause instanceof kind)) return cause.message;
  }
  return undefined;
}
