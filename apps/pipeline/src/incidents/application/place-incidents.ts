import type { City } from "../domain/locality.ts";
import {
  DEDUP_RADIUS_METERS,
  DEDUP_WINDOW_DAYS,
  type DedupIncident,
  type GeocodedPlace,
  hasUnknownDate,
  isDoubtBacked,
  isSureDuplicate,
  knownDistance,
  LOOSE_CANDIDATES,
  mayAskAnyJudge,
  mayAskAnyJudgeUnlocated,
  mayBeSameCrime,
  mayBeSameUnlocated,
  mayFollowUp,
  merge,
  namePlaceInCommon,
  type PlaceQuery,
  placementOf,
  sharesNamedArea,
  typesOfSameCrime,
  UNLOCATED_CANDIDATES,
} from "../domain/placement.ts";
import { type DuplicateJudge, type Geocoder, isCallFailure, type PlacementRepository } from "../domain/ports.ts";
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
 * rejects for good included, so that is never deferred.
 */
export async function locateWith(geocoders: Geocoder[], query: PlaceQuery): Promise<Located> {
  let erred = false;
  for (const geocoder of geocoders) {
    try {
      const place = await geocoder.locate(query);
      if (place) return { place, geocoder: geocoder.name, afterFailure: erred };
    } catch {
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
 * A judge that was not measured (see `isMeasuredJudge`) is not asked about the pairs that only the words of the notes
 * tell apart: see `mayAskAnyJudge` and `mayAskAnyJudgeUnlocated`. Nor, once a nearer one left a doubt, about any with no known distance.
 */
export const deduplicateIncidents =
  (repo: PlacementRepository, judge: DuplicateJudge, budget: Budget, cities: City[], recomparison?: Recomparison) =>
  async (limit = STAGE_BATCH): Promise<DeduplicationSummary> => {
    const summary: DeduplicationSummary = { compared: 0, merged: 0, possibleDuplicates: 0 };
    const measured = isMeasuredJudge(judge.name);

    async function ask(a: DedupIncident, b: DedupIncident, distanceMeters: number | null) {
      const asked = [{ a, b, distanceMeters }];
      const [paid] = (await judge.alreadyPaid?.(asked)) ?? [];
      const questions = paid ? asked : await budget.affordable(asked, judge.maxCostUsd);
      if (questions.length === 0) return "unsure" as const;
      const [answer] = await recordingSpend(budget, "deduplicate", (record) => judge.judge(questions, record));
      return !answer || isCallFailure(answer) ? ("unsure" as const) : answer.verdict;
    }

    for (const incoming of await repo.undeduplicated(limit)) {
      summary.compared++;
      const byPlaceInCommon = (a: DedupIncident, b: DedupIncident) => Number(namePlaceInCommon(incoming, b)) - Number(namePlaceInCommon(incoming, a));
      // Nothing to compare: it is outside every urban area, or it has no place to compare.
      const comparable = incoming.location !== null && incoming.dismissalReason !== "outside_urban_area";
      const candidates = comparable
        ? (await repo.candidates(incoming, DEDUP_RADIUS_METERS, DEDUP_WINDOW_DAYS)).filter(({ incident }) => mayFollowUp(incoming, incident))
        : [];
      let doubtful: DedupIncident | undefined;
      const doubt = (candidate: DedupIncident) => {
        doubtful ??= candidate;
        if (incoming.status !== "dismissed") recomparison?.onDoubt(candidate, incoming);
      };
      let target: DedupIncident | undefined;
      for (const { incident: candidate, distanceMeters } of candidates) {
        const verdict = !recomparison && isSureDuplicate(candidate, incoming, distanceMeters) ? "same" : await ask(candidate, incoming, sharesNamedArea(candidate, incoming) ? null : distanceMeters);
        if (verdict === "same") {
          target = candidate;
          break;
        }
        // An unknown date, or a neighborhood both name, brings them together by chance: a doubt then takes neither off the map.
        if (verdict === "unsure" && !sharesNamedArea(candidate, incoming) && !hasUnknownDate(candidate) && !hasUnknownDate(incoming)) doubt(candidate);
      }
      const doubtsSameType = doubtful !== undefined;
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
          const verdict = await ask(candidate, incoming, knownDistance(candidate, incoming, distanceMeters));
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
          if ((await ask(candidate, incoming, null)) === "same") {
            target = candidate;
            break;
          }
        }
      }
      if (target) {
        recomparison?.onMerge(target, incoming);
        await repo.merge(incoming.id, target.id, merge(target, incoming));
        summary.merged++;
      } else if (doubtful && incoming.status !== "dismissed" && !recomparison) {
        await repo.markPossibleDuplicates(doubtful, incoming);
        summary.possibleDuplicates++;
      } else {
        await repo.markDeduplicated(incoming.id);
      }
    }
    return summary;
  };
