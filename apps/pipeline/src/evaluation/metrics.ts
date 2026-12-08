import type { Classification, ExtractedIncident, LlmUsage } from "../incidents/index.ts";
import type { GoldIncident, GoldPublication } from "./golden-set.ts";

const ratio = (part: number, whole: number) => (whole === 0 ? null : part / whole);

export type Cost = { calls: number; inputTokens: number; outputTokens: number; usd: number; usdPer1000Publications: number };

export function costOf(usage: LlmUsage[], publications: number): Cost {
  const usd = usage.reduce((sum, u) => sum + u.costUsd, 0);
  return {
    calls: usage.length,
    inputTokens: usage.reduce((sum, u) => sum + u.inputTokens, 0),
    outputTokens: usage.reduce((sum, u) => sum + u.outputTokens, 0),
    usd,
    usdPer1000Publications: publications === 0 ? 0 : (usd / publications) * 1000,
  };
}

const supportsIncidents = (gold: GoldPublication) => gold.incidents.length > 0;

/**
 * A filter's recall is the share of Publications with at least one Incident that it lets through; it
 * must stay at or above 98%. `precision` is the share of what it lets through that has Incidents, and
 * `dropRate` the share of Publications without Incidents it drops, which is what it saves.
 */
export function filterMetrics(gold: GoldPublication[], answers: { passes: boolean }[]) {
  const positives = gold.filter(supportsIncidents);
  const negatives = gold.filter((g) => !supportsIncidents(g));
  const missed = gold.filter((g, i) => supportsIncidents(g) && !answers[i]?.passes).map((g) => g.id);
  const dropped = gold.filter((g, i) => !supportsIncidents(g) && !answers[i]?.passes).length;
  const passed = gold.filter((_, i) => answers[i]?.passes).length;
  return {
    recall: ratio(positives.length - missed.length, positives.length),
    precision: ratio(positives.length - missed.length, passed),
    dropRate: ratio(dropped, negatives.length),
    passRate: ratio(passed, answers.length),
    missed,
  };
}

/** Whether the classifier tells Publications with Incidents from those without, and why it discards. */
export function classifierMetrics(gold: GoldPublication[], answers: Classification[]) {
  let truePositives = 0;
  let falsePositives = 0;
  let rightReason = 0;
  let trueNegatives = 0;
  const missed: string[] = [];
  gold.forEach((g, i) => {
    const answer = answers[i];
    if (!answer) return;
    if (answer.reportsIncident) {
      if (supportsIncidents(g)) truePositives++;
      else falsePositives++;
    } else if (supportsIncidents(g)) {
      missed.push(g.id);
    } else {
      trueNegatives++;
      if (answer.discardReason === g.discardReason) rightReason++;
    }
  });
  return {
    recall: ratio(truePositives, truePositives + missed.length),
    precision: ratio(truePositives, truePositives + falsePositives),
    discardReasonAccuracy: ratio(rightReason, trueNegatives),
    missed,
  };
}

/**
 * Pairs each Publication's extracted Incidents with its labeled ones: same crime type first, preferring
 * the same date. A type error leaves both sides unmatched, so it lowers recall and precision at once.
 */
function match(gold: GoldIncident[], extracted: ExtractedIncident[]) {
  const left = [...extracted];
  const pairs: [GoldIncident, ExtractedIncident][] = [];
  for (const g of gold) {
    const sameType = left.filter((e) => e.crimeType === g.crimeType);
    const best = sameType.find((e) => e.occurredOn === g.occurredOn) ?? sameType[0];
    if (best) {
      pairs.push([g, best]);
      left.splice(left.indexOf(best), 1);
    }
  }
  return pairs;
}

/**
 * The Incidents the extractor says happened: a follow-up's report that rules a crime out is kept as a
 * dismissed Incident only to settle the earlier one, and the golden set labels such a note as no crime.
 */
const crimes = (extracted: ExtractedIncident[] | undefined) => (extracted ?? []).filter((e) => e.status !== "dismissed");

/** How well the extractor lists a Publication's Incidents, after taxonomy v1's rules. */
export function extractorMetrics(gold: GoldPublication[], extracted: ExtractedIncident[][]) {
  let goldCount = 0;
  let extractedCount = 0;
  const pairs: [GoldIncident, ExtractedIncident][] = [];
  const wrongCount: string[] = [];
  gold.forEach((g, i) => {
    const mine = crimes(extracted[i]);
    goldCount += g.incidents.length;
    extractedCount += mine.length;
    pairs.push(...match(g.incidents, mine));
    if (mine.length !== g.incidents.length) wrongCount.push(g.id);
  });
  const agree = (same: (g: GoldIncident, e: ExtractedIncident) => boolean) =>
    ratio(pairs.filter(([g, e]) => same(g, e)).length, pairs.length);
  return {
    recall: ratio(pairs.length, goldCount),
    precision: ratio(pairs.length, extractedCount),
    dateAccuracy: agree((g, e) => g.occurredOn === e.occurredOn),
    approximateAccuracy: agree((g, e) => g.approximate === e.occurredOnApproximate),
    statusAccuracy: agree((g, e) => g.status === e.status),
    locationPrecisionAccuracy: agree((g, e) => g.locationPrecision === e.locationPrecision),
    goldIncidents: goldCount,
    extractedIncidents: extractedCount,
    wrongIncidentCount: wrongCount,
  };
}

/**
 * The extractor's precision end to end: run over every Publication, those without Incidents included,
 * so the Incidents it makes up from notes that report none (a column, a trial, statistics) count as
 * false ones, as they would if the classifier let such a note through.
 */
export function extractorEndToEndMetrics(gold: GoldPublication[], extracted: ExtractedIncident[][]) {
  let extractedCount = 0;
  let matched = 0;
  const fromNegatives: string[] = [];
  gold.forEach((g, i) => {
    const mine = crimes(extracted[i]);
    extractedCount += mine.length;
    matched += match(g.incidents, mine).length;
    if (!supportsIncidents(g) && mine.length > 0) fromNegatives.push(g.id);
  });
  return { endToEndPrecision: ratio(matched, extractedCount), madeUpFrom: fromNegatives };
}
