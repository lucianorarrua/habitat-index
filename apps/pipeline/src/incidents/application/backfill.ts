import type { AssessmentRepository, HistoryCounts, HistoryWindow, SpendLedger } from "../domain/ports.ts";
import type { AssessmentSummary } from "./assess-publications.ts";

/** Publications per round: each is one lot for a provider with a batch API, and what a failed lot may cost. */
const HISTORY_ROUND = 500;

/** `deferred` counts the Publications of the window left unassessed because the backfill's budget ran out. */
export type HistoryAssessment = { assessed: number; deferred: number };

/**
 * Assesses the window's Publications a round at a time, the newest first, so if the budget runs out it is
 * the oldest history that is missing. Running it again goes on from where it stopped. `onRound` hears how
 * many are assessed so far.
 */
export const assessHistory =
  (repo: AssessmentRepository, assess: (urls: string[]) => Promise<AssessmentSummary>, window: HistoryWindow) =>
  async (onRound: (assessed: number) => void = () => {}): Promise<HistoryAssessment> => {
    let assessed = 0;
    for (;;) {
      const urls = await repo.pendingHistory(window, HISTORY_ROUND);
      if (urls.length === 0) return { assessed, deferred: 0 };
      const round = await assess(urls);
      assessed += round.assessed.length;
      onRound(assessed);
      // Going on would classify again, and pay again, what could not be extracted.
      if (round.deferred.length > 0) return { assessed, deferred: await repo.countPendingHistory(window) };
    }
  };

export type HistorySummary = { sources: HistoryCounts[]; total: HistoryCounts; spentUsd: number };

/** What came out of the backfill, per Source, and what it has spent. */
export const summarizeHistory =
  (repo: AssessmentRepository, ledger: SpendLedger, window: HistoryWindow) => async (): Promise<HistorySummary> => ({
    ...(await repo.summarizeHistory(window)),
    spentUsd: await ledger.spentOnBackfill(),
  });
