import type { AssessmentRepository, HistoryCounts, HistoryWindow, SpendLedger, StageSpend } from "../domain/ports.ts";
import type { AssessmentSummary } from "./assess-publications.ts";

/** Publications per round: each is one lot for a provider with a batch API, and what a failed lot may cost. */
const HISTORY_ROUND = 500;

/** `deferred` counts the Publications of the window left unassessed because the backfill's budget ran out. */
export type HistoryAssessment = { assessed: number; deferred: number };

/**
 * Assesses the window's Publications a round at a time, the newest first, so if the budget runs out it is
 * the oldest history that is missing. Running it again goes on from where it stopped. `onRound` hears how
 * many are assessed so far. It stops after `limit` Publications, when given.
 */
export const assessHistory =
  (repo: AssessmentRepository, assess: (urls: string[]) => Promise<AssessmentSummary>, window: HistoryWindow) =>
  async (onRound: (assessed: number) => void = () => {}, limit = Infinity): Promise<HistoryAssessment> => {
    let assessed = 0;
    for (let left = limit; ; ) {
      const urls = left > 0 ? await repo.pendingHistory(window, Math.min(HISTORY_ROUND, left)) : [];
      if (urls.length === 0) return { assessed, deferred: 0 };
      left -= urls.length;
      const round = await assess(urls);
      assessed += round.assessed.length;
      onRound(assessed);
      // Going on would classify again, and pay again, what could not be extracted.
      if (round.deferred.length > 0) return { assessed, deferred: await repo.countPendingHistory(window) };
    }
  };

/** What the backfill's budget spent between two readings of the ledger's totals, per stage and model. */
export function backfillSpendBetween(before: StageSpend[], after: StageSpend[]): StageSpend[] {
  return after.flatMap((now) => {
    if (now.budget !== "backfill") return [];
    const then = before.find((b) => b.budget === now.budget && b.stage === now.stage && b.model === now.model);
    const calls = now.calls - (then?.calls ?? 0);
    if (calls === 0) return [];
    return {
      ...now,
      calls,
      inputTokens: now.inputTokens - (then?.inputTokens ?? 0),
      outputTokens: now.outputTokens - (then?.outputTokens ?? 0),
      costUsd: now.costUsd - (then?.costUsd ?? 0),
    };
  });
}

export type HistorySummary = { sources: HistoryCounts[]; total: HistoryCounts; spentUsd: number };

/** What came out of the backfill, per Source, and what it has spent. */
export const summarizeHistory =
  (repo: AssessmentRepository, ledger: SpendLedger, window: HistoryWindow) => async (): Promise<HistorySummary> => ({
    ...(await repo.summarizeHistory(window)),
    spentUsd: await ledger.spentOnBackfill(),
  });
