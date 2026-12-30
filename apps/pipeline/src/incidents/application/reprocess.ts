import type { LocationPrecision } from "../domain/extraction.ts";
import type { City } from "../domain/locality.ts";
import { CONFIRMED, type DedupIncident, type GeocodedPlace, hasUnknownDate, type PlaceQuery, placementOf, REVIEWER_GEOCODER } from "../domain/placement.ts";
import { precisionRank } from "@habitat/shared";
import { type DuplicateJudge, type Geocoder, isCallFailure, type PairJudge, type ReprocessedIncident, type ReprocessRepository } from "../domain/ports.ts";
import type { Budget } from "./budget.ts";
import { deduplicateIncidents, type Located, locateWith } from "./place-incidents.ts";

/** What an operator needs to recognize an Incident by. */
export type IncidentSummary = Pick<DedupIncident, "id" | "title" | "crimeType" | "occurredOn" | "locationText" | "neighborhood" | "localityHint" | "status">;

export type ReprocessReport = {
  /** Whether the changes were stored. */
  applied: boolean;
  relocated: { incident: IncidentSummary; from: LocationPrecision | null; to: LocationPrecision; geocoder: string | null }[];
  dismissed: IncidentSummary[];
  merged: { kept: IncidentSummary; absorbed: IncidentSummary }[];
  /** Possible duplicates the model now tells apart, or that no rule compares any more: confirmed, or left with their other doubt. */
  settled: IncidentSummary[];
  /** Incidents left where they were because a geocoder failed, even if a later one placed them: it may have placed them elsewhere. */
  unchecked: number;
};

/** The model budget does not cover every comparison, so nothing was changed. */
export class ReprocessBudgetSpent extends Error {}
/** The model did not answer about some pair, so nothing was changed. */
export class ReprocessInterrupted extends Error {}
/** Some Incidents still wait to be compared for the first time. */
export class IncidentsWaiting extends Error {}

/**
 * After how many failures in a row a run stops asking a geocoder: it is down or refusing this machine, and asking it
 * about hundreds more Incidents only takes time and may prolong the refusal. A lone failure or two does not stop it.
 */
export const GEOCODER_FAILURES_LIMIT = 5;

/** The geocoder, which fails at once, with nothing asked, after `GEOCODER_FAILURES_LIMIT` failures in a row. */
function givingUp(geocoder: Geocoder): Geocoder {
  let failures = 0;
  return {
    name: geocoder.name,
    async locate(query) {
      if (failures >= GEOCODER_FAILURES_LIMIT) throw new Error(`${geocoder.name} failed ${failures} times in a row: it is not asked again in this run.`);
      try {
        const place = await geocoder.locate(query);
        failures = 0;
        return place;
      } catch (error) {
        failures++;
        throw error;
      }
    },
  };
}

const summaryOf = ({ id, title, crimeType, occurredOn, locationText, neighborhood, localityHint, status }: DedupIncident): IncidentSummary => ({
  id, title, crimeType, occurredOn, locationText, neighborhood, localityHint, status,
});

/** Everything of an Incident that a pass may change: two equal states give the same next pass. */
const stateOf = (incidents: ReprocessedIncident[]) => JSON.stringify(incidents.map((i) => [i.id, i]).sort(([a], [b]) => (a! < b! ? -1 : 1)));

/**
 * How far apart, in degrees, two points still count as one: about a centimeter, far below what any geocoder tells
 * apart, so that only rounding on the way to the database and back is ignored.
 */
const SAME_POINT_DEGREES = 1e-7;

const isMoved = (incident: DedupIncident, { point, precision }: GeocodedPlace) =>
  incident.location === null ||
  incident.geocodedPrecision !== precision ||
  Math.abs(incident.location.longitude - point.longitude) > SAME_POINT_DEGREES ||
  Math.abs(incident.location.latitude - point.latitude) > SAME_POINT_DEGREES;

/**
 * Locates and compares again the Incidents already processed, with today's rules and from what was extracted of their
 * Publications, which are not read again. By default it only tells what would change: everything runs for real and is
 * then undone. `apply` does it all again and stores it: the models' answers are kept, so no pair is asked about twice, and so
 * are the geocoding services', so what it stores differs from what was told only where one had failed or its answer expired.
 *
 * What a person settled stands: a dismissed Incident is never touched, one that a reviewer confirmed or placed stays
 * where it is, and two they told apart are never compared. A place changes only for one at least as precise,
 * and only when no geocoder failed on the way to it: that one may place it elsewhere on the next run.
 *
 * Every Incident is compared as if it had just arrived, in the order they were reported, except that the model always
 * decides, even for two at the same door, and that a doubt only marks two that were already pending as possible
 * duplicates: it takes no confirmed Incident off the map, nor one joined with a confirmed one. As a merge may bring new comparisons, it goes over them until
 * a pass changes nothing, so running it again finds nothing to do. When the model budget runs out, or
 * the model does not answer, it changes nothing.
 */
export const reprocessIncidents =
  (repo: ReprocessRepository, geocoders: Geocoder[], judge: DuplicateJudge, budget: Budget, cities: City[]) =>
  async ({ apply = false }: { apply?: boolean } = {}): Promise<ReprocessReport> => {
    if ((await repo.undeduplicated(1)).length > 0) throw new IncidentsWaiting("Some Incidents still wait to be compared for the first time.");

    const asked = geocoders.map(givingUp);
    const answers = new Map<string, Located>();
    const locate = async (query: PlaceQuery) => {
      const key = JSON.stringify(query);
      const answer = answers.get(key) ?? (await locateWith(asked, query));
      answers.set(key, answer);
      return answer;
    };
    const mayMove = ({ reviewed, geocoder }: ReprocessedIncident) => !reviewed && geocoder !== REVIEWER_GEOCODER;

    // Asked before anything is locked: it takes about a second each.
    for (const incident of await repo.processed()) if (mayMove(incident)) await locate(incident.query);

    const strictBudget: Budget = {
      async affordable(items, maxCostUsd) {
        const affordable = await budget.affordable(items, maxCostUsd);
        if (affordable.length < items.length) throw new ReprocessBudgetSpent("The model budget is spent before every pair was compared.");
        return affordable;
      },
      record: (stage, usage) => budget.record(stage, usage),
    };

    // A pair nobody answered about is no doubt: the next run would change what this one left.
    const strict = <Q>(asked: PairJudge<Q>): PairJudge<Q> => ({
      ...asked,
      async judge(questions, record) {
        const result = await asked.judge(questions, record);
        const failure = result.answers.find(isCallFailure);
        if (failure) throw new ReprocessInterrupted(`The model gave no answer about some pair (${failure.reason}).`);
        return result;
      },
    });
    const strictJudge: DuplicateJudge = { ...strict(judge), recall: strict(judge.recall), doubts: strict(judge.doubts) };

    return repo.rehearse(apply, async (tx) => {
      // Read again: a person may have decided on some while they were being located.
      const before = await tx.processed();
      const merged: ReprocessReport["merged"] = [];

      async function relocate(incident: ReprocessedIncident) {
        const located = await locate(incident.query);
        if (!located.place || located.afterFailure || !isMoved(incident, located.place)) return;
        const { place, geocoder } = located;
        // Neither a coarser place nor a bare locality replaces the point it has.
        if (incident.location && (place.precision === "none" || precisionRank(place.precision) < precisionRank(incident.geocodedPrecision))) return;
        const standing = incident.reviewReason === "unresolved_location" ? CONFIRMED : incident;
        const placement = placementOf(standing, place, await tx.urbanAreaAt(place.point));
        await tx.place(incident.id, placement, geocoder);
      }

      async function pass(incidents: ReprocessedIncident[]) {
        const doubted = new Set<string>();
        for (const incident of incidents) {
          let current = incident;
          if (incident.possibleDuplicateOf) {
            doubted.add(incident.id);
            // One whose partner was dismissed has no pointer: that doubt is a reviewer's, and stays.
            const standing = incident.reviewReason === "possible_duplicate" ? CONFIRMED : incident;
            await tx.reopen(incident.id, standing);
            current = { ...incident, status: standing.status, reviewReason: standing.reviewReason, dismissalReason: standing.dismissalReason };
          }
          if (mayMove(incident)) await relocate(current);
        }
        await tx.restartDeduplication();
        const doubts: [DedupIncident, DedupIncident][] = [];
        const absorbed = new Set<string>();
        const deduplicate = deduplicateIncidents(tx, strictJudge, strictBudget, cities, {
          onDoubt: (candidate, incoming) => doubts.push([candidate, incoming]),
          onMerge: (kept, gone) => {
            merged.push({ kept: summaryOf(kept), absorbed: summaryOf(gone) });
            absorbed.add(gone.id);
            // It now tells what a confirmed one told, so no doubt may take it off the map. One with an unknown date was not on it.
            if (!doubted.has(gone.id) && !hasUnknownDate(gone)) doubted.delete(kept.id);
          },
        });
        while ((await deduplicate()).compared > 0);
        // Only now, so that a doubt about one never kept it from being joined with a third.
        const marked = new Set<string>();
        for (const [candidate, incoming] of doubts) {
          // Each keeps the first doubt that still holds, as when it first arrived.
          if (marked.has(incoming.id) || ![candidate, incoming].every(({ id }) => doubted.has(id) && !absorbed.has(id))) continue;
          // As they stand now: a merge after the doubt may have settled what either was pending for.
          const [one, other] = [await tx.find(candidate.id), await tx.find(incoming.id)];
          if (!one || !other) continue;
          await tx.markPossibleDuplicates(one, other);
          marked.add(incoming.id);
        }
      }

      let current = before;
      for (;;) {
        await pass(current);
        const next = await tx.processed();
        if (stateOf(next) === stateOf(current)) break;
        current = next;
      }

      const after = new Map(current.map((incident) => [incident.id, incident]));
      const absorbed = new Set(merged.map((pair) => pair.absorbed.id));
      const kept = before.flatMap((old) => (after.has(old.id) ? [{ old, now: after.get(old.id)! }] : []));
      const moved = kept.filter(({ old, now }) => now.location && isMoved(old, { point: now.location, precision: now.geocodedPrecision ?? "none" }));
      return {
        applied: apply,
        relocated: moved.map(({ old, now }) => ({ incident: summaryOf(now), from: old.location && old.geocodedPrecision, to: now.geocodedPrecision ?? "none", geocoder: now.geocoder })),
        dismissed: before.filter(({ id }) => !after.has(id) && !absorbed.has(id)).map(summaryOf),
        merged,
        settled: kept.filter(({ old, now }) => old.possibleDuplicateOf !== null && now.possibleDuplicateOf === null).map(({ now }) => summaryOf(now)),
        unchecked: before.filter((incident) => {
          const answer = mayMove(incident) ? answers.get(JSON.stringify(incident.query)) : undefined;
          return answer !== undefined && (answer.place ? answer.afterFailure : answer.deferred);
        }).length,
      };
    });
  };
