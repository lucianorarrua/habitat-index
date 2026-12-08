import { applyTaxonomyRules, type DiscardReason, type Provenance, type PublicationText } from "../domain/extraction.ts";
import {
  type Assessment,
  type DuplicateJudge,
  type AssessmentRepository,
  type IncidentExtractor,
  isCallFailure,
  LlmStageError,
  type PublicationClassifier,
  type PublicationFilter,
  type SpendLedger,
  type SpendStage,
  type StageResult,
} from "../domain/ports.ts";

/** The monthly ceiling on model spend, in USD: once reached, the LLM stages stop until next month. */
export const MONTHLY_BUDGET_USD = 20;

/** How many Publications one sweep of `assessPending` takes. */
const PENDING_SWEEP = 50;

export type LlmStages = { filter: PublicationFilter; classifier: PublicationClassifier; extractor: IncidentExtractor; judge: DuplicateJudge };

export type AssessedPublication =
  | { url: string; outcome: "filtered_out" }
  | { url: string; outcome: "discarded"; discardReason: DiscardReason }
  | { url: string; outcome: "extracted"; incidents: number }
  | { url: string; outcome: "failed"; failure: string };

/** `deferred` holds the Publications left for later because the month's budget ran out. */
export type AssessmentSummary = { assessed: AssessedPublication[]; deferred: string[] };

export type AssessOptions = { monthlyBudgetUsd?: number; now?: () => Date };

/**
 * Runs the LLM stages over Publications not assessed yet: the cheap filter, then the classifier, then
 * the extractor, whose Incidents go through taxonomy v1's rules before they are stored with their
 * provenance. Each stage works on the whole list at once, so an adapter can batch it.
 *
 * Every call a stage pays for is recorded, even when the stage then fails. Before each stage, once the
 * month's spend has reached the ceiling, the Publications still waiting for a model are deferred (left
 * unassessed) and nothing more is spent; a stage already running may go past the ceiling by its own
 * cost. A Publication the model cannot answer for is marked failed, so no sweep pays for it again.
 * Idempotent: an assessed Publication is skipped.
 */
export const assessPublications =
  (
    repo: AssessmentRepository,
    ledger: SpendLedger,
    { filter, classifier, extractor }: LlmStages,
    { monthlyBudgetUsd = MONTHLY_BUDGET_USD, now = () => new Date() }: AssessOptions = {},
  ) =>
  async (urls: string[]): Promise<AssessmentSummary> => {
    const provenance: Provenance = { filter: filter.name, classifier: classifier.name, extractor: extractor.name };
    const assessed: AssessedPublication[] = [];
    const publications = await repo.unassessed(urls);
    const order = new Map(publications.map((p, i) => [p.url, i]));
    const summary = (deferred: PublicationText[]): AssessmentSummary => ({
      assessed: assessed.sort((a, b) => order.get(a.url)! - order.get(b.url)!),
      deferred: deferred.map((p) => p.url),
    });

    const conclude = async (url: string, assessment: Assessment, result: AssessedPublication) => {
      await repo.save(url, assessment);
      assessed.push(result);
    };

    /**
     * Runs one stage over the Publications still waiting and concludes those it settles; returns the
     * ones that go on to the next stage, or `"deferred"` when the budget is spent.
     */
    async function stage<A extends object>(
      name: SpendStage,
      waiting: PublicationText[],
      call: (publications: PublicationText[]) => Promise<StageResult<A>>,
      settle: (publication: PublicationText, answer: A) => Promise<boolean>,
    ): Promise<PublicationText[] | "deferred"> {
      if (waiting.length === 0) return [];
      if ((await ledger.spentInMonth(now())) >= monthlyBudgetUsd) return "deferred";
      let result: StageResult<A>;
      try {
        result = await call(waiting);
      } catch (error) {
        if (error instanceof LlmStageError) await ledger.record(name, error.usage, now());
        throw error;
      }
      await ledger.record(name, result.usage, now());
      const next: PublicationText[] = [];
      for (const [i, publication] of waiting.entries()) {
        const answer = result.answers[i];
        if (answer === undefined) throw new Error(`The ${name} stage gave no answer for ${publication.url}.`);
        if (isCallFailure(answer)) {
          const failure = answer.reason;
          await conclude(publication.url, { outcome: "failed", failure, provenance }, { url: publication.url, outcome: "failed", failure });
        } else if (await settle(publication, answer)) {
          next.push(publication);
        }
      }
      return next;
    }

    const discard = async (url: string, discardReason: DiscardReason) => {
      await conclude(url, { outcome: "discarded", discardReason, provenance }, { url, outcome: "discarded", discardReason });
      return false;
    };

    const passing = await stage("filter", publications, (list) => filter.filter(list), async ({ url }, { passes }) => {
      if (passes) return true;
      await conclude(url, { outcome: "filtered_out", provenance }, { url, outcome: "filtered_out" });
      return false;
    });
    if (passing === "deferred") return summary(publications);

    const reporting = await stage("classify", passing, (list) => classifier.classify(list), async ({ url }, answer) =>
      answer.reportsIncident ? true : discard(url, answer.discardReason),
    );
    if (reporting === "deferred") return summary(passing);

    const extracted = await stage("extract", reporting, (list) => extractor.extract(list), async ({ url, publishedOn }, answer) => {
      const incidents = applyTaxonomyRules(answer.incidents, publishedOn);
      // Everything reported was excluded by the taxonomy, or the extractor found nothing to date and place.
      if (incidents.length === 0) return discard(url, answer.discardReason ?? "excluded_by_taxonomy");
      await conclude(url, { outcome: "extracted", incidents, provenance }, { url, outcome: "extracted", incidents: incidents.length });
      return false;
    });
    return summary(extracted === "deferred" ? reporting : []);
  };

/**
 * Assesses the oldest Publications still waiting, such as those deferred when the budget ran out.
 * `busy` names the Publications something else is about to assess or is assessing (their own job), so
 * the sweep leaves them to it instead of paying for them twice.
 */
export const assessPending =
  (repo: AssessmentRepository, assess: (urls: string[]) => Promise<AssessmentSummary>, busy: () => Promise<ReadonlySet<string>>) =>
  async (limit = PENDING_SWEEP): Promise<AssessmentSummary> =>
    assess((await repo.pending(limit, await busy())).map((publication) => publication.url));
