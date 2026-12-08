import type { Point } from "@habitat/shared";
import type { LocationPrecision } from "../domain/extraction.ts";
import { CONFIRMED, merge, placementOf } from "../domain/placement.ts";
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

/** What the provenance names as the geocoder of an Incident a reviewer placed by hand. */
export const REVIEWER_GEOCODER = "reviewer";

/** The Incidents pending review, oldest first, with what made them pending. */
export const pendingIncidents = (repo: ReviewRepository) => () => repo.pending();

/**
 * Applies a reviewer's decision to an Incident. Confirming one that was pending as a possible duplicate
 * says it is a different Incident from its partner, so the partner, pending for that doubt alone, is
 * confirmed too. Confirming or dismissing it settles the pair either way: a partner pending for a doubt
 * of its own keeps it, without the pointer. Dismissing one says nothing about whether its partner is
 * real, so a partner pending for the duplicate doubt alone stays so, now for a reviewer to look at on its
 * own. Merging settles the doubt the other way: the absorbing Incident is confirmed unless it was
 * dismissed.
 */
export const resolveIncident =
  (repo: ReviewRepository & PlacementRepository) =>
  async (id: string, resolution: Resolution): Promise<void> => {
    const incident = await repo.find(id);
    if (!incident) throw new IncidentNotFound(`No Incident has the id ${id}.`);
    // The other Incident of its pair, while it still points back to this one.
    const pairedWith = async () => {
      const partner = incident.possibleDuplicateOf ? await repo.find(incident.possibleDuplicateOf) : undefined;
      return partner?.possibleDuplicateOf === id ? partner : undefined;
    };
    switch (resolution.action) {
      case "confirm": {
        const partner = await pairedWith();
        await repo.settle(id, CONFIRMED);
        if (partner?.status === "pending_review" && partner.reviewReason === "possible_duplicate") await repo.settle(partner.id, CONFIRMED);
        else if (partner) await repo.forgetPossibleDuplicate(partner.id);
        return;
      }
      case "dismiss": {
        const partner = await pairedWith();
        await repo.settle(id, { status: "dismissed", reviewReason: null, dismissalReason: "ruled_out" });
        if (partner) await repo.forgetPossibleDuplicate(partner.id);
        return;
      }
      case "merge": {
        const target = await repo.find(resolution.into);
        if (!target) throw new IncidentNotFound(`No Incident has the id ${resolution.into}.`);
        const merged = merge(target, incident);
        const settled = merged.status === "dismissed" ? merged : { ...merged, ...CONFIRMED };
        return repo.merge(id, target.id, settled);
      }
      case "locate": {
        const urbanArea = await repo.urbanAreaAt(resolution.point);
        // What kept it pending was the location, which the reviewer just gave.
        const standing = incident.reviewReason === "unresolved_location" ? CONFIRMED : incident;
        const place = { point: resolution.point, precision: resolution.precision ?? "address" };
        return repo.relocate(id, placementOf(standing, place, urbanArea), REVIEWER_GEOCODER);
      }
    }
  };
