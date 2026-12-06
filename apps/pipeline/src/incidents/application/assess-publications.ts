import { applyTaxonomyRules, type DiscardReason, type Provenance, type PublicationText } from "../domain/extraction.ts";
import type {
  AssessmentRepository,
  IncidentExtractor,
  PublicationClassifier,
  PublicationFilter,
  SpendLedger,
} from "../domain/ports.ts";

/** The monthly ceiling on model spend, in USD: once reached, the LLM stages stop until next month. */
export const MONTHLY_BUDGET_USD = 20;

export type LlmStages = { filter: PublicationFilter; classifier: PublicationClassifier; extractor: IncidentExtractor };

export type AssessedPublication =
  | { url: string; outcome: "filtered_out" }
  | { url: string; outcome: "discarded"; discardReason: DiscardReason }
  | { url: string; outcome: "extracted"; incidents: number };

/** `deferred` holds the Publications left for later because the month's budget ran out. */
export type AssessmentSummary = { assessed: AssessedPublication[]; deferred: string[] };

export type AssessOptions = { monthlyBudgetUsd?: number; now?: () => Date };

/**
 * Runs the LLM stages over Publications not assessed yet: the cheap filter, then the classifier, then
 * the extractor, whose Incidents go through taxonomy v1's rules before they are stored with their
 * provenance. Each stage works on the whole list at once, so an adapter can batch it. The spend of each
 * stage is recorded; once the month's spend reaches the ceiling, the Publications still waiting for a
 * model are deferred (left unassessed) and nothing more is spent. Idempotent: an assessed Publication
 * is skipped.
 */
/** How many Publications one sweep of `assessPending` takes. */
const PENDING_SWEEP = 50;

export const assessPublications =
  (
    repo: AssessmentRepository,
    ledger: SpendLedger,
    { filter, classifier, extractor }: LlmStages,
    { monthlyBudgetUsd = MONTHLY_BUDGET_USD, now = () => new Date() }: AssessOptions = {},
  ) =>
  async (urls: string[]): Promise<AssessmentSummary> => {
    const provenance: Provenance = {
      filter: filter.name,
      classifier: classifier.name,
      extractor: extractor.name,
      promptVersion: extractor.promptVersion,
    };
    const assessed: AssessedPublication[] = [];
    const budgetLeft = async () => (await ledger.spentInMonth(now())) < monthlyBudgetUsd;

    let publications = await repo.unassessed(urls);
    const order = new Map(publications.map((p, i) => [p.url, i]));
    const done = (deferred: PublicationText[] = []): AssessmentSummary => ({
      assessed: assessed.sort((a, b) => order.get(a.url)! - order.get(b.url)!),
      deferred: deferred.map((p) => p.url),
    });
    if (publications.length === 0) return done();
    if (!(await budgetLeft())) return done(publications);

    const filtered = await filter.filter(publications);
    await ledger.record("filter", filtered.usage, now());
    const passing: PublicationText[] = [];
    for (const [i, publication] of publications.entries()) {
      if (filtered.answers[i]?.passes) {
        passing.push(publication);
      } else {
        await repo.save(publication.url, { outcome: "filtered_out", provenance });
        assessed.push({ url: publication.url, outcome: "filtered_out" });
      }
    }

    publications = passing;
    if (publications.length === 0) return done();
    if (!(await budgetLeft())) return done(publications);
    const classified = await classifier.classify(publications);
    await ledger.record("classify", classified.usage, now());
    const reporting: PublicationText[] = [];
    for (const [i, publication] of publications.entries()) {
      const answer = classified.answers[i];
      if (!answer) throw new Error(`The classifier gave no answer for ${publication.url}.`);
      if (answer.reportsIncident) {
        reporting.push(publication);
      } else {
        await repo.save(publication.url, { outcome: "discarded", discardReason: answer.discardReason, provenance });
        assessed.push({ url: publication.url, outcome: "discarded", discardReason: answer.discardReason });
      }
    }

    publications = reporting;
    if (publications.length === 0) return done();
    if (!(await budgetLeft())) return done(publications);
    const extracted = await extractor.extract(publications);
    await ledger.record("extract", extracted.usage, now());
    for (const [i, publication] of publications.entries()) {
      const answer = extracted.answers[i];
      if (!answer) throw new Error(`The extractor gave no answer for ${publication.url}.`);
      const incidents = applyTaxonomyRules(answer.incidents, publication.publishedOn);
      if (incidents.length === 0) {
        // Everything reported was excluded by the taxonomy, or the extractor found nothing to date and place.
        const discardReason = answer.discardReason ?? "excluded_by_taxonomy";
        await repo.save(publication.url, { outcome: "discarded", discardReason, provenance });
        assessed.push({ url: publication.url, outcome: "discarded", discardReason });
      } else {
        await repo.save(publication.url, { outcome: "extracted", incidents, provenance });
        assessed.push({ url: publication.url, outcome: "extracted", incidents: incidents.length });
      }
    }
    return done();
  };

/** Assesses the oldest Publications still waiting, such as those deferred when the budget ran out. */
export const assessPending =
  (repo: AssessmentRepository, assess: (urls: string[]) => Promise<AssessmentSummary>) =>
  async (limit = PENDING_SWEEP): Promise<AssessmentSummary> =>
    assess((await repo.pending(limit)).map((publication) => publication.url));
