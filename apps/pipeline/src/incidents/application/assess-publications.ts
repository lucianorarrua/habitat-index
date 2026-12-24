import { applyTaxonomyRules, type DiscardReason, type Provenance, type PublicationText } from "../domain/extraction.ts";
import {
  type AlreadyPaid,
  type Assessment,
  type DuplicateJudge,
  type AssessmentRepository,
  type IncidentExtractor,
  isCallFailure,
  type PublicationClassifier,
  type PublicationFilter,
  type SentBatches,
  type CostBound,
  type RecordSpend,
  type SpendStage,
  type StageResult,
} from "../domain/ports.ts";
import { type Budget, recordingSpend } from "./budget.ts";

/** How many Publications one sweep of `assessPending` takes. */
const PENDING_SWEEP = 50;

export type LlmStages = {
  filter: PublicationFilter;
  classifier: PublicationClassifier;
  extractor: IncidentExtractor;
  judge: DuplicateJudge;
  /** Set when some stage sends its calls in batches. */
  batches?: SentBatches;
};

export type AssessedPublication =
  | { url: string; outcome: "filtered_out" }
  | { url: string; outcome: "discarded"; discardReason: DiscardReason }
  | { url: string; outcome: "extracted"; incidents: number }
  | { url: string; outcome: "failed"; failure: string };

/** `deferred` holds the Publications left for later because the budget ran out. */
export type AssessmentSummary = { assessed: AssessedPublication[]; deferred: string[] };

/**
 * Runs the LLM stages over Publications not assessed yet: the cheap filter, then the classifier, then
 * the extractor, whose Incidents go through taxonomy v1's rules before they are stored with their
 * provenance. Each stage works on the whole list at once, so an adapter can batch it, unless one asks for smaller
 * lots (see `MaxLotSize`): then each lot goes through every stage before the next.
 *
 * Every call a stage pays for is recorded as soon as it answers (see `recordingSpend`), even when the stage then
 * fails. Each stage calls the model only for the Publications the budget still affords, in as many rounds as
 * that takes, and the rest are deferred (left unassessed). Those an interrupted run already paid for need no
 * budget: they go first, on their own.
 * A Publication the model cannot answer for is marked failed, so no sweep pays for it again.
 * Idempotent: an assessed Publication is skipped.
 */
export const assessPublications =
  (
    repo: AssessmentRepository,
    budget: Budget,
    { filter, classifier, extractor }: LlmStages,
  ) =>
  async (urls: string[]): Promise<AssessmentSummary> => {
    const provenance: Provenance = { filter: filter.name, classifier: classifier.name, extractor: extractor.name };
    const assessed: AssessedPublication[] = [];
    const publications = await repo.unassessed(urls);
    const order = new Map(publications.map((p, i) => [p.url, i]));
    const byOrder = (a: { url: string }, b: { url: string }) => order.get(a.url)! - order.get(b.url)!;
    const deferred: PublicationText[] = [];
    const lotSize = Math.min(classifier.maxLotSize ?? Infinity, extractor.maxLotSize ?? Infinity, Math.max(publications.length, 1));

    const conclude = async (url: string, assessment: Assessment, result: AssessedPublication) => {
      await repo.save(url, assessment);
      assessed.push(result);
    };

    /**
     * Runs one stage over the Publications still waiting and concludes those it settles; returns the
     * ones that go on to the next stage. Those the budget does not afford are deferred.
     */
    async function stage<A extends object>(
      name: SpendStage,
      waiting: PublicationText[],
      { maxCostUsd, alreadyPaid }: { maxCostUsd: CostBound<PublicationText>; alreadyPaid?: AlreadyPaid<PublicationText> },
      call: (publications: PublicationText[], record: RecordSpend) => Promise<StageResult<A>>,
      settle: (publication: PublicationText, answer: A) => Promise<boolean>,
    ): Promise<PublicationText[]> {
      const next: PublicationText[] = [];
      const paid = (await alreadyPaid?.(waiting)) ?? [];
      let left = waiting.filter((_, i) => !paid[i]);
      let round = waiting.filter((_, i) => paid[i]);
      while (round.length > 0 || left.length > 0) {
        if (round.length === 0) {
          round = await budget.affordable(left, maxCostUsd);
          if (round.length === 0) {
            deferred.push(...left);
            break;
          }
          left = left.slice(round.length);
        }
        const asked = round;
        const answers = await recordingSpend(budget, name, (record) => call(asked, record));
        for (const [i, publication] of asked.entries()) {
          const answer = answers[i];
          if (answer === undefined) throw new Error(`The ${name} stage gave no answer for ${publication.url}.`);
          if (isCallFailure(answer)) {
            const failure = answer.reason;
            await conclude(publication.url, { outcome: "failed", failure, provenance }, { url: publication.url, outcome: "failed", failure });
          } else if (await settle(publication, answer)) {
            next.push(publication);
          }
        }
        round = [];
      }
      return next.sort(byOrder);
    }

    const discard = async (url: string, discardReason: DiscardReason) => {
      await conclude(url, { outcome: "discarded", discardReason, provenance }, { url, outcome: "discarded", discardReason });
      return false;
    };

    const assessLot = async (list: PublicationText[]) => {
      const passing = await stage("filter", list, filter, (list, record) => filter.filter(list, record), async ({ url }, { passes }) => {
        if (passes) return true;
        await conclude(url, { outcome: "filtered_out", provenance }, { url, outcome: "filtered_out" });
        return false;
      });

      const reporting = await stage("classify", passing, classifier, (list, record) => classifier.classify(list, record), async ({ url }, answer) =>
        answer.reportsIncident ? true : discard(url, answer.discardReason),
      );

      await stage("extract", reporting, extractor, (list, record) => extractor.extract(list, record), async ({ url, publishedOn }, answer) => {
        const incidents = applyTaxonomyRules(answer.incidents, publishedOn);
        // Everything reported was excluded by the taxonomy, or the extractor found nothing to date and place.
        if (incidents.length === 0) return discard(url, answer.discardReason ?? "excluded_by_taxonomy");
        await conclude(url, { outcome: "extracted", incidents, provenance }, { url, outcome: "extracted", incidents: incidents.length });
        return false;
      });
    };

    for (let start = 0; start < publications.length; start += lotSize) {
      await assessLot(publications.slice(start, start + lotSize));
      // Out of budget: another lot would pay to classify what could not be extracted.
      if (deferred.length > 0) {
        deferred.push(...publications.slice(start + lotSize));
        break;
      }
    }
    return { assessed: assessed.sort(byOrder), deferred: deferred.sort(byOrder).map((p) => p.url) };
  };

/**
 * Assesses the oldest Publications still waiting, such as those deferred when the budget ran out.
 * `busy` names the Publications something else is about to assess or is assessing (their own job), so
 * the sweep leaves them to it instead of paying for them twice. Those not current as of `from` are left to
 * the historical backfill, which has its own budget.
 */
export const assessPending =
  (repo: AssessmentRepository, assess: (urls: string[]) => Promise<AssessmentSummary>, busy: () => Promise<ReadonlySet<string>>, from?: string) =>
  async (limit = PENDING_SWEEP): Promise<AssessmentSummary> =>
    assess((await repo.pending(limit, await busy(), from)).map((publication) => publication.url));
