import {
  DEDUP_RADIUS_METERS,
  DEDUP_WINDOW_DAYS,
  type DedupIncident,
  type GeocodedPlace,
  isSureDuplicate,
  mayFollowUp,
  merge,
  placementOf,
} from "../domain/placement.ts";
import { type DuplicateJudge, type Geocoder, isCallFailure, type PlacementRepository, type SpendLedger } from "../domain/ports.ts";
import { MONTHLY_BUDGET_USD } from "./assess-publications.ts";

/** How many Incidents one run of each stage takes. */
const STAGE_BATCH = 200;

/** `deferred` counts the Incidents left for a later run because a geocoder was down. */
export type GeocodingSummary = { placed: number; unresolved: number; dismissed: number; deferred: number };

/**
 * Geocodes the Incidents not geocoded yet: each geocoder is tried in order (Georef first, then the
 * fallback) until one resolves the place, and the urban area's polygon decides where the Incident
 * belongs (see `placementOf`). The geocoder that placed it goes into its provenance. A geocoder that
 * errs (it is down) counts as failed, so the next one tries; when none resolved the place and one erred,
 * the Incident is deferred, left ungeocoded for a later run (the hourly sweep sends one), so a fault
 * upstream neither leaves it pending for good nor holds back the Incidents after it.
 */
export const geocodeIncidents =
  (repo: PlacementRepository, geocoders: Geocoder[]) =>
  async (limit = STAGE_BATCH): Promise<GeocodingSummary> => {
    const summary: GeocodingSummary = { placed: 0, unresolved: 0, dismissed: 0, deferred: 0 };
    for (const incident of await repo.ungeocoded(limit)) {
      let place: GeocodedPlace | null = null;
      let geocoder: string | null = null;
      let erred = false;
      for (const candidate of geocoders) {
        try {
          place = await candidate.locate(incident.query);
        } catch {
          // A geocoder that is down is a geocoder that failed: the next one tries.
          erred = true;
          continue;
        }
        if (place) {
          geocoder = candidate.name;
          break;
        }
      }
      // Unresolved maybe only because a geocoder was down: it waits for a later run rather than going pending.
      if (!place && erred) {
        summary.deferred++;
        continue;
      }
      const urbanArea = place ? await repo.urbanAreaAt(place.point) : null;
      const placement = placementOf(incident, place, urbanArea);
      await repo.place(incident.id, placement, geocoder);
      if (placement.status === "dismissed") summary.dismissed++;
      else if (placement.location === null) summary.unresolved++;
      else summary.placed++;
    }
    return summary;
  };

export type DeduplicationSummary = { compared: number; merged: number; possibleDuplicates: number };

export type DeduplicateOptions = { monthlyBudgetUsd?: number; now?: () => Date };

/**
 * Compares each geocoded Incident with those compared before it, one at a time so two duplicates
 * never miss each other: the candidates are Incidents of the same type within `DEDUP_RADIUS_METERS` and
 * `DEDUP_WINDOW_DAYS`. A candidate surely the same is merged at once; for the doubtful ones a model
 * decides. When it is not sure either (or the month's model budget is spent), nothing is merged: both
 * Incidents stay apart, pending review as possible duplicates. A merged Incident accumulates the
 * Publications of the later one, and a pending one is recalculated from it (see `merge`).
 */
export const deduplicateIncidents =
  (
    repo: PlacementRepository,
    judge: DuplicateJudge,
    ledger: SpendLedger,
    { monthlyBudgetUsd = MONTHLY_BUDGET_USD, now = () => new Date() }: DeduplicateOptions = {},
  ) =>
  async (limit = STAGE_BATCH): Promise<DeduplicationSummary> => {
    const summary: DeduplicationSummary = { compared: 0, merged: 0, possibleDuplicates: 0 };

    async function ask(a: DedupIncident, b: DedupIncident, distanceMeters: number) {
      if ((await ledger.spentInMonth(now())) >= monthlyBudgetUsd) return "unsure" as const;
      const { answers, usage } = await judge.judge([{ a, b, distanceMeters }]);
      await ledger.record("deduplicate", usage, now());
      const answer = answers[0];
      return !answer || isCallFailure(answer) ? ("unsure" as const) : answer.verdict;
    }

    for (const incoming of await repo.undeduplicated(limit)) {
      summary.compared++;
      // Nothing to compare: it is outside every urban area, or it has no place to compare.
      const comparable = incoming.location !== null && incoming.dismissalReason !== "outside_urban_area";
      const candidates = comparable
        ? (await repo.candidates(incoming, DEDUP_RADIUS_METERS, DEDUP_WINDOW_DAYS)).filter(({ incident }) => mayFollowUp(incoming, incident))
        : [];
      let doubtful: DedupIncident | undefined;
      let target: DedupIncident | undefined;
      for (const { incident: candidate, distanceMeters } of candidates) {
        const verdict = isSureDuplicate(candidate, incoming, distanceMeters) ? "same" : await ask(candidate, incoming, distanceMeters);
        if (verdict === "same") {
          target = candidate;
          break;
        }
        if (verdict === "unsure") doubtful ??= candidate;
      }
      if (target) {
        await repo.merge(incoming.id, target.id, merge(target, incoming));
        summary.merged++;
      } else if (doubtful && incoming.status !== "dismissed") {
        await repo.markPossibleDuplicates(doubtful, incoming);
        summary.possibleDuplicates++;
      } else {
        await repo.markDeduplicated(incoming.id);
      }
    }
    return summary;
  };
