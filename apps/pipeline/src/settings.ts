import { UsageError } from "./cli-errors.ts";
import { BACKFILL_BUDGET_USD, MAX_BACKFILL_BUDGET_USD } from "./incidents/index.ts";

/** The backfill's budget as the operator sets it, or the default when it is not set; anything unclear is refused. */
export function backfillBudgetFrom(setting: string | undefined): number {
  if (!setting) return BACKFILL_BUDGET_USD;
  const usd = Number(setting);
  if (!(usd > 0 && usd <= MAX_BACKFILL_BUDGET_USD)) {
    throw new UsageError(`BACKFILL_BUDGET_USD="${setting}" must be a number of USD above 0 and up to ${MAX_BACKFILL_BUDGET_USD}.`);
  }
  return usd;
}
