import type { Point } from "@habitat/shared";
import type { LocationPrecision } from "../domain/extraction.ts";
import { merge, placementOf } from "../domain/placement.ts";
import type { PlacementRepository, ReviewRepository } from "../domain/ports.ts";

/** What a reviewer decides about a pending Incident. */
export type Resolution =
  | { action: "confirm" }
  | { action: "dismiss" }
  /** It is the same Incident as `into`, which absorbs it. */
  | { action: "merge"; into: string }
  /**
   * It happened at `point`, known to `precision` (an address by default): the polygon decides again where
   * it belongs, and it is compared with the others again.
   */
  | { action: "locate"; point: Point; precision?: LocationPrecision };

export class IncidentNotFound extends Error {}

/** The Incidents pending review, oldest first, with what made them pending. */
export const pendingIncidents = (repo: ReviewRepository) => () => repo.pending();

/**
 * Applies a reviewer's decision to an Incident. Confirming one that was pending as a possible duplicate
 * says it is a different Incident from its partner, so the partner, pending for that same doubt, is
 * confirmed too. Merging settles the doubt the other way: the absorbing Incident is confirmed unless it
 * was dismissed.
 */
export const resolveIncident =
  (repo: ReviewRepository & PlacementRepository) =>
  async (id: string, resolution: Resolution): Promise<void> => {
    const incident = await repo.find(id);
    if (!incident) throw new IncidentNotFound(`No Incident has the id ${id}.`);
    const confirmed = { status: "confirmed", reviewReason: null, dismissalReason: null } as const;
    switch (resolution.action) {
      case "confirm": {
        await repo.settle(id, confirmed);
        const partner = incident.possibleDuplicateOf ? await repo.find(incident.possibleDuplicateOf) : undefined;
        if (partner?.status === "pending_review" && partner.reviewReason === "possible_duplicate") await repo.settle(partner.id, confirmed);
        return;
      }
      case "dismiss":
        return repo.settle(id, { status: "dismissed", reviewReason: null, dismissalReason: "ruled_out" });
      case "merge": {
        const target = await repo.find(resolution.into);
        if (!target) throw new IncidentNotFound(`No Incident has the id ${resolution.into}.`);
        const merged = merge(target, incident);
        const settled = merged.status === "dismissed" ? merged : { ...merged, ...confirmed };
        return repo.merge(id, target.id, settled);
      }
      case "locate": {
        const urbanArea = await repo.urbanAreaAt(resolution.point);
        // What kept it pending was the location, which the reviewer just gave.
        const standing = incident.reviewReason === "unresolved_location" ? confirmed : incident;
        const place = { point: resolution.point, precision: resolution.precision ?? "address" };
        return repo.relocate(id, placementOf(standing, place, urbanArea));
      }
    }
  };
