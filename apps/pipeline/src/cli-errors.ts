import { IncidentNotFound, IncidentWithoutLocation, UnconfirmedBatch } from "./incidents/index.ts";

/** A command line the CLI cannot run as written: an unknown command or wrong arguments. */
export class UsageError extends Error {}

/** The errors an operator causes and can fix from their message alone, so no stack trace helps them. */
const EXPECTED = [UsageError, IncidentNotFound, IncidentWithoutLocation, UnconfirmedBatch];

/**
 * The message to print, alone, for an error the operator caused (see `EXPECTED`), or `undefined` for any
 * other error, which must surface with its stack trace.
 */
export const expectedErrorMessage = (error: unknown): string | undefined =>
  EXPECTED.some((kind) => error instanceof kind) ? (error as Error).message : undefined;
