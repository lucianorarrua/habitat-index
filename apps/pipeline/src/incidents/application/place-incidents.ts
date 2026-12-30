import { isPrecise } from "@habitat/shared";
import type { City } from "../domain/locality.ts";
import {
  DEDUP_RADIUS_METERS,
  DEDUP_WINDOW_DAYS,
  type DedupIncident,
  type DuplicateVerdict,
  type GeocodedPlace,
  hasUnknownDate,
  isComparedAnew,
  isDoubtBacked,
  isDoubtOnMap,
  isSureDuplicate,
  knownDistance,
  LOOSE_CANDIDATES,
  mayAskAnyJudge,
  mayAskAnyJudgeUnlocated,
  mayBeSameAttack,
  mayBeSameCrime,
  mayBeSameUnlocated,
  mayFollowUp,
  mayRecall,
  merge,
  namePlaceInCommon,
  type PlaceQuery,
  placementOf,
  RECALL_CANDIDATES,
  type RecallQuestion,
  SAME_ATTACK_DAYS,
  sharesNamedArea,
  SURE_DUPLICATE_METERS,
  typesOfSameCrime,
  UNDATED_PAST_DAYS,
  UNLOCATED_CANDIDATES,
} from "../domain/placement.ts";
import { type DuplicateJudge, type Geocoder, GeocodingHalt, isCallFailure, type PairJudge, type PlacementRepository } from "../domain/ports.ts";
import { isMeasuredJudge } from "../domain/measured-judges.ts";
import { type Budget, recordingSpend } from "./budget.ts";

/** How many Incidents one run of each stage takes. */
const STAGE_BATCH = 200;

/** `deferred` counts the Incidents left for a later run because a geocoder was down. */
export type GeocodingSummary = { placed: number; unresolved: number; dismissed: number; deferred: number };

/** Whether a geocoding run settled no Incident: deferring one is no progress, so it does not count. */
export const settledNone = ({ placed, unresolved, dismissed }: GeocodingSummary) => placed + unresolved + dismissed === 0;

/** Where the geocoders put a place (see `locateWith`). */
export type Located = { place: GeocodedPlace; geocoder: string; afterFailure: boolean } | { place: null; deferred: boolean };

/**
 * Where the geocoders, tried in order, put a place: the first that resolves it wins. A geocoder that
 * errs (it is down) counts as failed, so the next one tries; `afterFailure` says one asked before the winner
 * erred, so it may have placed it elsewhere, and `deferred` says none resolved it while one
 * erred, so it may resolve later. A geocoder answers `null` for a place it cannot resolve, a request it
 * rejects for good included, so that is never deferred. A `GeocodingHalt` is no geocoder's failure: it is thrown.
 */
export async function locateWith(geocoders: Geocoder[], query: PlaceQuery): Promise<Located> {
  let erred = false;
  for (const geocoder of geocoders) {
    try {
      const place = await geocoder.locate(query);
      if (place) return { place, geocoder: geocoder.name, afterFailure: erred };
    } catch (error) {
      if (error instanceof GeocodingHalt) throw error;
      erred = true;
    }
  }
  return { place: null, deferred: erred };
}

/**
 * Geocodes the Incidents not geocoded yet: each geocoder is tried in order (see `locateWith`) until one resolves the place, and the urban area's polygon decides where
 * the Incident belongs (see `placementOf`). The geocoder that placed it goes into its provenance. When
 * none resolved the place and one was down, the Incident is deferred: left ungeocoded for a later run
 * (the hourly sweep sends one), behind the Incidents never tried, so a fault upstream neither leaves it
 * pending for good nor holds back the Incidents after it, however many wait.
 */
export const geocodeIncidents =
  (repo: PlacementRepository, geocoders: Geocoder[]) =>
  async (limit = STAGE_BATCH): Promise<GeocodingSummary> => {
    const summary: GeocodingSummary = { placed: 0, unresolved: 0, dismissed: 0, deferred: 0 };
    for (const incident of await repo.ungeocoded(limit)) {
      const located = await locateWith(geocoders, incident.query);
      // Unresolved maybe only because a geocoder was down: it waits for a later run rather than going pending.
      if (located.place === null && located.deferred) {
        await repo.deferGeocoding(incident.id);
        summary.deferred++;
        continue;
      }
      const urbanArea = located.place ? await repo.urbanAreaAt(located.place.point) : null;
      const placement = placementOf(incident, located.place, urbanArea);
      await repo.place(incident.id, placement, located.place ? located.geocoder : null);
      if (placement.status === "dismissed") summary.dismissed++;
      else if (placement.location === null) summary.unresolved++;
      else summary.placed++;
    }
    return summary;
  };

export type DeduplicationSummary = { compared: number; merged: number; possibleDuplicates: number };

/** How reprocessing compares Incidents that were already compared once: the model decides every pair. */
export type Recomparison = {
  /** Hears every doubt that would leave both pending, the first one first, to settle it once all are compared: none is marked here. */
  onDoubt: (candidate: DedupIncident, incoming: DedupIncident) => void;
  /** Hears each merge before it is stored. */
  onMerge: (kept: DedupIncident, absorbed: DedupIncident) => void;
};

/**
 * Compares each geocoded Incident with those compared before it, one at a time so two duplicates
 * never miss each other: the candidates are Incidents of the same type within `DEDUP_RADIUS_METERS` and
 * `DEDUP_WINDOW_DAYS`. A candidate surely the same is merged at once; for the doubtful ones a model
 * decides. When it is not sure either (or the model budget is spent), nothing is merged: both
 * Incidents stay apart, pending review as possible duplicates. A merged Incident accumulates the
 * Publications of the later one, and a pending one is recalculated from it (see `merge`). An Incident whose
 * date is unknown is compared by the day of its Publication, and only a "same" has any effect.
 *
 * When none matches, even if one left a doubt, it is compared with up to `LOOSE_CANDIDATES` confirmed Incidents that may be the same crime
 * told differently (see `mayBeSameCrime`): of a related type, such as a wounded person who later died, or
 * placed only on a street, or in a neighborhood when both notes name a place in common, where the distance says
 * nothing. Those that name a place in common go first, then the nearest. The model always decides and only a "same" merges. A doubt marks both as possible duplicates, as above,
 * unless one is placed only on a street, both name the neighborhood one was put in, or they lie far apart: with no distance to back it, a doubt takes neither off
 * the map.
 *
 * An Incident with no place is compared with up to `LOOSE_CANDIDATES` placed ones that name a place in common (see
 * `mayBeSameUnlocated`), as a placed one is with those left pending with no place, whichever came first.
 *
 * When no placed Incident matches, the report may still follow up one left pending with no place: those
 * of the same type (or a related one, when they name a place in common) within `DEDUP_WINDOW_DAYS`, in the same town
 * when both name one, and with no open doubt about duplicates, the closest in date first (up to `UNLOCATED_CANDIDATES`). With no distance to go by,
 * the model always decides, and only a "same" merges: a doubt keeps them apart without marking them
 * possible duplicates, so a matching town alone never takes a confirmed Incident off the map. Those that name a place in
 * common go first here too.
 *
 * An unknown date says only that the crime happened well before the note that recalls it, maybe years. So one that
 * matched none so far is also compared with those of the same type that happened at least `UNDATED_PAST_DAYS` before that note, and with others of unknown
 * date, by place alone (see `mayRecall`). A dated one looks, the other way round, for those that recall it, and takes
 * in every one. The search goes on after each join, so that the order they arrive in seldom matters (docs/deduplication-calibration.md lists when it does):
 * `RECALL_CANDIDATES` questions for each report, first about those at the same door, then those that name a place in common,
 * then the nearest. Here too only a "same" has any effect. The model
 * reads the notes in this search from the start (see `DuplicateJudge`), and is not asked here about one it was already asked about above.
 *
 * In every other search the model answers first without the notes. When that leaves it in doubt about two Incidents on the map, it is asked again with a note of
 * each, and that answer stands: "same" merges, "different" clears the doubt, and only when it doubts again are they left as said above.
 *
 * One Publication does not tell the same Incident twice, so no search above compares two that share one. The exception is an attack
 * told by its victims, a homicide and a wounded person: it is one homicide (see `mayBeSameAttack`), so those are compared last, always by their notes,
 * and only a "same" has any effect.
 *
 * A judge that was not measured (see `isMeasuredJudge`) is not asked about the pairs that only the words of the notes
 * tell apart: see `mayAskAnyJudge` and `mayAskAnyJudgeUnlocated`. Nor is it about an unknown date out of the window, about a pair a second time, or about two that share a Publication. Nor, once a nearer one left a doubt, about any with no known distance.
 */
export const deduplicateIncidents =
  (repo: PlacementRepository, judge: DuplicateJudge, budget: Budget, cities: City[], recomparison?: Recomparison) =>
  async (limit = STAGE_BATCH): Promise<DeduplicationSummary> => {
    const summary: DeduplicationSummary = { compared: 0, merged: 0, possibleDuplicates: 0 };
    const measured = isMeasuredJudge("pairs", judge.name);
    const settlesDoubts = isMeasuredJudge("doubts", judge.doubts.name);

    /** What the model says, or `undefined` when it gave no usable answer or the budget does not reach. */
    async function ask<Q>(asked: PairJudge<Q>, question: Q): Promise<DuplicateVerdict | undefined> {
      const [paid] = (await asked.alreadyPaid?.([question])) ?? [];
      const questions = paid ? [question] : await budget.affordable([question], asked.maxCostUsd);
      if (questions.length === 0) return undefined;
      const [answer] = await recordingSpend(budget, "deduplicate", (record) => asked.judge(questions, record));
      return !answer || isCallFailure(answer) ? undefined : answer.verdict;
    }

    async function askWithNotes(asked: PairJudge<RecallQuestion>, a: DedupIncident, b: DedupIncident, distanceMeters: number | null) {
      const [ofA, ofB] = [await repo.noteExcerpt(a.id, b.id), await repo.noteExcerpt(b.id, a.id)];
      return ask(asked, { a: { ...a, excerpt: ofA }, b: { ...b, excerpt: ofB }, distanceMeters });
    }

    /** The Incidents that may be `incident` when either date is unknown, in the order to ask about them. */
    async function rankedRecalls(incident: DedupIncident) {
      // At the same door, then naming a place in common, then the rest.
      const rank = (candidate: DedupIncident, distanceMeters: number | null) => {
        const isSameDoor = distanceMeters !== null && distanceMeters <= SURE_DUPLICATE_METERS && isPrecise(incident.geocodedPrecision) && isPrecise(candidate.geocodedPrecision);
        return isSameDoor ? 0 : namePlaceInCommon(incident, candidate) ? 1 : 2;
      };
      return (await repo.recallCandidates(incident, UNDATED_PAST_DAYS))
        .filter(({ incident: candidate, distanceMeters }) => mayFollowUp(incident, candidate) && mayRecall(cities, incident, candidate, distanceMeters))
        // The sort is stable: each rank stays nearest first.
        .sort((a, b) => rank(a.incident, a.distanceMeters) - rank(b.incident, b.distanceMeters));
    }

    /** Leaves the result waiting to be compared until its search ends: if the model stops answering before, the next run takes it up. */
    async function join(target: DedupIncident, absorbed: DedupIncident): Promise<DedupIncident> {
      recomparison?.onMerge(target, absorbed);
      const merged = merge(target, absorbed);
      await repo.merge(absorbed.id, target.id, merged, { waiting: true });
      summary.merged++;
      return { ...target, ...merged };
    }

    /**
     * Joins `incident` with those that may be the same crime when either date is unknown, and tells what it ends as and whether that is still to be compared. One with
     * an unknown date goes into the other. It goes on after each join, since what was joined may be compared with
     * others, and asks up to `RECALL_CANDIDATES` questions in all, about none of the ones in `asked`.
     */
    async function joinRecalls(incident: DedupIncident, asked: Set<string>): Promise<{ settled: DedupIncident; isChanged: boolean }> {
      let current = incident;
      let isChanged = false;
      let candidates = await rankedRecalls(current);
      for (let questions = 0; questions < RECALL_CANDIDATES; questions++) {
        const next = candidates.find(({ incident: candidate }) => !asked.has(candidate.id));
        if (!next) break;
        const { incident: candidate, distanceMeters } = next;
        asked.add(candidate.id);
        if ((await askWithNotes(judge.recall, candidate, current, knownDistance(candidate, current, distanceMeters))) !== "same") continue;
        const [kept, absorbed] = hasUnknownDate(current) ? [candidate, current] : [current, candidate];
        current = await join(kept, absorbed);
        isChanged ||= isComparedAnew(kept, current);
        // Read again: it now has the other's Publications too, and this search joins no two crimes of one Publication.
        candidates = await rankedRecalls(current);
      }
      return { settled: current, isChanged };
    }

    /**
     * Joins `incident` with those of the same attack that a Publication of its own also tells (see `mayBeSameAttack`), and tells what it ends
     * as and whether that is still to be compared. It asks up to `LOOSE_CANDIDATES` questions.
     */
    async function joinSameAttack(incident: DedupIncident): Promise<{ settled: DedupIncident; isChanged: boolean }> {
      let current = incident;
      let isChanged = false;
      const asked = new Set<string>();
      while (asked.size < LOOSE_CANDIDATES) {
        // Read again after each join: it now has the other's Publications too.
        const next = (await repo.candidatesOfOneNote(current, typesOfSameCrime(current.crimeType), SAME_ATTACK_DAYS)).find(
          ({ incident: candidate, distanceMeters }) => !asked.has(candidate.id) && mayBeSameAttack(cities, current, candidate, distanceMeters),
        );
        if (!next) break;
        const { incident: candidate, distanceMeters } = next;
        asked.add(candidate.id);
        if ((await askWithNotes(judge.doubts, candidate, current, knownDistance(candidate, current, distanceMeters))) !== "same") continue;
        current = await join(candidate, current);
        isChanged ||= isComparedAnew(candidate, current);
      }
      return { settled: current, isChanged };
    }

    /**
     * Compares `incoming` once with the others, and tells what it ends as, whether that is still to be compared (a merge
     * made it another one) and those the model doubted about.
     */
    async function compare(incoming: DedupIncident) {
      const byPlaceInCommon = (a: DedupIncident, b: DedupIncident) => Number(namePlaceInCommon(incoming, b)) - Number(namePlaceInCommon(incoming, a));
      // Nothing to compare: it is outside every urban area, or it has no place to compare.
      const comparable = incoming.location !== null && incoming.dismissalReason !== "outside_urban_area";
      const candidates = comparable
        ? (await repo.candidates(incoming, DEDUP_RADIUS_METERS, DEDUP_WINDOW_DAYS)).filter(({ incident }) => mayFollowUp(incoming, incident))
        : [];
      const asked = new Set<string>();
      const askAbout = async (candidate: DedupIncident, distanceMeters: number | null): Promise<DuplicateVerdict> => {
        asked.add(candidate.id);
        const verdict = await ask(judge, { a: candidate, b: incoming, distanceMeters });
        if (verdict !== "unsure" || !settlesDoubts || !isDoubtOnMap(candidate, incoming)) return verdict ?? "unsure";
        return (await askWithNotes(judge.doubts, candidate, incoming, distanceMeters)) ?? "unsure";
      };
      const doubts: DedupIncident[] = [];
      const doubt = (candidate: DedupIncident) => {
        doubts.push(candidate);
        if (incoming.status !== "dismissed") recomparison?.onDoubt(candidate, incoming);
      };
      let target: DedupIncident | undefined;
      for (const { incident: candidate, distanceMeters } of candidates) {
        const verdict = !recomparison && isSureDuplicate(candidate, incoming, distanceMeters) ? "same" : await askAbout(candidate, sharesNamedArea(candidate, incoming) ? null : distanceMeters);
        if (verdict === "same") {
          target = candidate;
          break;
        }
        // An unknown date, or a neighborhood both name, brings them together by chance: a doubt then takes neither off the map.
        if (verdict === "unsure" && !sharesNamedArea(candidate, incoming) && !hasUnknownDate(candidate) && !hasUnknownDate(incoming)) doubt(candidate);
      }
      const doubtsSameType = doubts.length > 0;
      // A doubt does not end the search: a "same" still wins over it.
      if (!target && comparable) {
        const compared = new Set(candidates.map(({ incident }) => incident.id));
        const loose = (await repo.placedCandidates(incoming, typesOfSameCrime(incoming.crimeType), DEDUP_WINDOW_DAYS))
          .filter(({ incident, distanceMeters }) => !compared.has(incident.id) && mayBeSameCrime(cities, incoming, incident, distanceMeters))
          .filter(({ incident, distanceMeters }) => measured || (mayAskAnyJudge(incoming, incident, distanceMeters) && !(doubtsSameType && knownDistance(incoming, incident, distanceMeters) === null)))
          // The sort is stable: each half stays nearest first.
          .sort((a, b) => byPlaceInCommon(a.incident, b.incident))
          .slice(0, LOOSE_CANDIDATES);
        for (const { incident: candidate, distanceMeters } of loose) {
          const verdict = await askAbout(candidate, knownDistance(candidate, incoming, distanceMeters));
          if (verdict === "same") {
            target = candidate;
            break;
          }
          if (verdict === "unsure" && isDoubtBacked(candidate, incoming, distanceMeters)) doubt(candidate);
        }
      }
      if (!target && incoming.dismissalReason !== "outside_urban_area") {
        const types = typesOfSameCrime(incoming.crimeType);
        const mayBeSame = (candidate: DedupIncident) =>
          mayBeSameUnlocated(cities, incoming, candidate) && (measured || (!doubtsSameType && mayAskAnyJudgeUnlocated(incoming, candidate)));
        const located = incoming.location ? [] : (await repo.locatedCandidates(incoming, types, DEDUP_WINDOW_DAYS)).filter(mayBeSame).slice(0, LOOSE_CANDIDATES);
        const unlocated = (await repo.unlocatedCandidates(incoming, types, DEDUP_WINDOW_DAYS))
          .filter(mayBeSame)
          // Stable too: each half stays closest in date first.
          .sort(byPlaceInCommon)
          .slice(0, UNLOCATED_CANDIDATES);
        for (const candidate of [...located, ...unlocated]) {
          if ((await askAbout(candidate, null)) === "same") {
            target = candidate;
            break;
          }
        }
      }
      const settled = target ? await join(target, incoming) : incoming;
      if (target && isComparedAnew(target, settled)) return { settled, isChanged: true, doubts };
      // A dated one that the report did not change was already compared with those that may recall it.
      const maySeekRecalls = (!target || hasUnknownDate(target)) && isMeasuredJudge("recall", judge.recall.name) && incoming.dismissalReason !== "outside_urban_area";
      const recalled = maySeekRecalls ? await joinRecalls(settled, asked) : { settled, isChanged: false };
      if (recalled.isChanged || !settlesDoubts) return { ...recalled, doubts };
      return { ...(await joinSameAttack(recalled.settled)), doubts };
    }

    for (const report of await repo.undeduplicated(limit)) {
      summary.compared++;
      const first = await compare(report);
      let { settled, isChanged, doubts } = first;
      // Each round follows a merge, so they end.
      while (isChanged) ({ settled, isChanged, doubts } = await compare(settled));
      // The last round tells what is still in doubt. One that was in none at first stays on the map: only what the Incident became raises it.
      const doubtful = doubts.find(({ id }) => first.doubts.some((doubted) => doubted.id === id));
      if (settled.id === report.id && doubtful && report.status !== "dismissed" && !recomparison) {
        await repo.markPossibleDuplicates(doubtful, settled);
        summary.possibleDuplicates++;
      } else {
        await repo.markDeduplicated(settled.id);
      }
    }
    return summary;
  };
