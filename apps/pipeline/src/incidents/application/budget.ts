import type { BudgetName, CostBound, LlmUsage, SpendLedger, SpendStage } from "../domain/ports.ts";

/** The monthly ceiling on model spend, in USD: once reached, the LLM stages stop until next month. */
export const MONTHLY_BUDGET_USD = 20;

/** The historical backfill's one-off budget, in USD, apart from the monthly ceiling: what it may spend unless told otherwise. */
export const BACKFILL_BUDGET_USD = 10;
/** The most that budget may ever be set to. */
export const MAX_BACKFILL_BUDGET_USD = 50;

/** The backfill's budget as the operator sets it, or the default when it is not set; anything unclear is refused. */
export function backfillBudgetFrom(setting: string | undefined): number {
  if (!setting) return BACKFILL_BUDGET_USD;
  const usd = Number(setting);
  if (!(usd > 0 && usd <= MAX_BACKFILL_BUDGET_USD)) {
    throw new Error(`BACKFILL_BUDGET_USD="${setting}" must be a number of USD above 0 and up to ${MAX_BACKFILL_BUDGET_USD}.`);
  }
  return usd;
}

/**
 * What the backfill leaves unspent while it assesses, for the duplicate judge that runs last: without it,
 * every doubtful pair would end pending review, off the map. A tenth of the budget, up to 3 USD.
 */
export const judgeReserve = (budgetUsd: number) => Math.min(3, budgetUsd / 10);

/** What the LLM stages may spend, and where their spend is recorded. */
export interface Budget {
  /** The first of `items` whose calls may be made now, none once the budget is spent. */
  affordable<T>(items: T[], maxCostUsd: CostBound<T>): Promise<T[]>;
  record(stage: SpendStage, usage: LlmUsage[]): Promise<void>;
}

const recorder = (ledger: SpendLedger, name: BudgetName, now: () => Date) => (stage: SpendStage, usage: LlmUsage[]) =>
  ledger.record(stage, usage, now(), name);

/** The monthly ceiling: it lets a stage start while there is anything left, so one may go past it by its own cost. */
export const monthlyBudget = (ledger: SpendLedger, limitUsd = MONTHLY_BUDGET_USD, now = () => new Date()): Budget => ({
  affordable: async (items) => ((await ledger.spentInMonth(now())) < limitUsd ? items : []),
  record: recorder(ledger, "monthly", now),
});

/** The backfill's budget, never exceeded: only the calls that fit at the most they can cost are made. */
export const backfillBudget = (ledger: SpendLedger, limitUsd: number, now = () => new Date()): Budget => ({
  async affordable(items, maxCostUsd) {
    let left = limitUsd - (await ledger.spentOnBackfill());
    const over = items.findIndex((item) => (left -= maxCostUsd(item)) < 0);
    return over < 0 ? items : items.slice(0, over);
  },
  record: recorder(ledger, "backfill", now),
});
