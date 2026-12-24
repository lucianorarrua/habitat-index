import type { Point } from "@habitat/shared";
import type { LocationPrecision } from "../domain/extraction.ts";
import { CONFIRMED, dismissed, hasUnknownDate, mergeByReviewer, placementOf, REVIEWER_GEOCODER } from "../domain/placement.ts";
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

/** Merging deletes the absorbed Incident, so one merged into itself would be lost. */
export class IncidentMergedIntoItself extends Error {}

/** A confirmed Incident needs a place: with none, it would reach neither the map nor the pending list. */
export class IncidentWithoutLocation extends Error {}

/** A confirmed Incident needs its date: the one stored while it is unknown is only the Publication's day. */
export class IncidentWithoutDate extends Error {}

/** The Incidents pending review, oldest first, with what made them pending. */
export const pendingIncidents = (repo: ReviewRepository) => () => repo.pending();

/**
 * Applies a reviewer's decision to an Incident. Confirming one that was pending as a possible duplicate
 * says it is a different Incident from its partner, so the partner, pending for that doubt alone, is
 * confirmed too, and the two are recorded as distinct: they are never compared or merged again. Confirming or dismissing it settles the pair either way: a partner pending for a doubt
 * of its own keeps it, without the pointer. Dismissing one says nothing about whether its partner is
 * real, so a partner pending for the duplicate doubt alone stays so, now for a reviewer to look at on its
 * own. Merging settles the doubt the other way: the absorbing Incident is confirmed unless it was
 * dismissed or neither one's cause is confirmed (see `mergeByReviewer`), and the partner of the absorbed one,
 * when it is not the absorbing one, is left as dismissing would leave it. One whose date is unknown is never
 * confirmed either, not even by merging another such one into it. An Incident with no place is never confirmed: confirming one is refused (place it with
 * `locate` or `dismiss` it), and a merge that leaves it with no place leaves it pending on its location.
 *
 * It is decided as a whole, on Incidents nobody else can change meanwhile: when another process, such as `reprocess`, is
 * changing one, it waits, and goes by what that one left. An Incident merged away in between is not found.
 */
export const resolveIncident =
  (reviews: ReviewRepository) =>
  (id: string, resolution: Resolution): Promise<void> =>
    reviews.decide((repo) => resolve(repo, id, resolution));

async function resolve(repo: ReviewRepository & PlacementRepository, given: string, resolution: Resolution): Promise<void> {
  const incident = await repo.find(given);
  if (!incident) throw new IncidentNotFound(`No Incident has the id ${given}.`);
  // As stored: the database takes an id in any letter case, but here ids are compared as text.
  const { id } = incident;
  // The other Incident of its pair, while it still points back to this one.
  const pairedWith = async () => {
    const partner = incident.possibleDuplicateOf ? await repo.find(incident.possibleDuplicateOf) : undefined;
    return partner?.possibleDuplicateOf === id ? partner : undefined;
  };
  switch (resolution.action) {
    case "confirm": {
      if (hasUnknownDate(incident)) {
        throw new IncidentWithoutDate(
          `Incident ${id} has no known date, so confirming it would put it on the map on the day of its Publication. ` +
            "Merge it into the Incident it recalls with: resolve <id> merge <into-id>, or rule it out with: resolve <id> dismiss",
        );
      }
      if (!incident.location) {
        throw new IncidentWithoutLocation(
          `Incident ${id} has no location, so confirming it would leave it off the map and out of the pending list. ` +
            "Place it with: resolve <id> locate <longitude> <latitude> [precision], or rule it out with: resolve <id> dismiss",
        );
      }
      const partner = await pairedWith();
      if (incident.possibleDuplicateOf) await repo.markDistinct(id, incident.possibleDuplicateOf);
      await repo.settle(id, CONFIRMED);
      await repo.markReviewed(id);
      if (partner?.status === "pending_review" && partner.reviewReason === "possible_duplicate") {
        await repo.settle(partner.id, CONFIRMED);
        await repo.markReviewed(partner.id);
      } else if (partner) await repo.forgetPossibleDuplicate(partner.id);
      return;
    }
    case "dismiss": {
      const partner = await pairedWith();
      await repo.settle(id, dismissed(incident, "ruled_out"));
      await repo.markReviewed(id);
      if (partner) await repo.forgetPossibleDuplicate(partner.id);
      return;
    }
    case "merge": {
      const target = await repo.find(resolution.into);
      if (!target) throw new IncidentNotFound(`No Incident has the id ${resolution.into}.`);
      if (target.id === id) throw new IncidentMergedIntoItself(`Incident ${id} cannot be merged into itself: give the id of the one it duplicates.`);
      const partner = await pairedWith();
      await repo.merge(id, target.id, mergeByReviewer(target, incident));
      await repo.markReviewed(target.id);
      if (partner && partner.id !== target.id) await repo.forgetPossibleDuplicate(partner.id);
      return;
    }
    case "locate": {
      const urbanArea = await repo.urbanAreaAt(resolution.point);
      // What kept it pending was the location, which the reviewer just gave.
      const standing = incident.reviewReason === "unresolved_location" ? CONFIRMED : incident;
      const place = { point: resolution.point, precision: resolution.precision ?? "address" };
      await repo.relocate(id, placementOf(standing, place, urbanArea), REVIEWER_GEOCODER);
      return repo.markReviewed(id);
    }
  }
}
