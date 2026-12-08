import type { CrimeType, Point } from "@habitat/shared";
import type { DismissalReason, IncidentStatus, LocationPrecision, ReviewReason } from "./extraction.ts";

/**
 * Deduplication thresholds, calibrated on the golden set's duplicate groups (see
 * docs/calibracion-deduplicacion.md): two Incidents of the same type are duplicate candidates when they
 * lie within `DEDUP_RADIUS_METERS` of each other and their dates differ by `DEDUP_WINDOW_DAYS` or less.
 */
export const DEDUP_RADIUS_METERS = 1000;
export const DEDUP_WINDOW_DAYS = 3;
/**
 * Two candidates are surely the same Incident, with no model asked, when both are placed at an address
 * or an intersection this close together on the same exact day.
 */
export const SURE_DUPLICATE_METERS = 150;

/** What a geocoder is asked: the place as the Publication words it, with the locality it names. */
export type PlaceQuery = {
  locationText: string | null;
  neighborhood: string | null;
  locality: string | null;
  /** The precision the Publication gives, so a geocoder knows what kind of place to look for. */
  precision: LocationPrecision;
};

/**
 * Where a geocoder put the place, and how precisely: `none` means it found only the locality, which can
 * tell an Incident outside the urban area but is no place for a marker.
 */
export type GeocodedPlace = { point: Point; precision: LocationPrecision };

export type Placement = {
  /** Null when the place could not be resolved finer than its locality. */
  location: Point | null;
  geocodedPrecision: LocationPrecision | null;
  urbanArea: string | null;
  status: IncidentStatus;
  reviewReason: ReviewReason | null;
  dismissalReason: DismissalReason | null;
};

type Standing = { status: IncidentStatus; reviewReason: ReviewReason | null; dismissalReason: DismissalReason | null };

/**
 * Where a geocoded Incident stands. The urban area's polygon decides, never the locality the Publication
 * names: a place outside every loaded urban area is dismissed (its Publication stays stored), and a place
 * that could not be resolved leaves the Incident pending review, unless only its locality was found and it
 * lies outside. An Incident already dismissed by its Publication stays so, but keeps its place so that
 * deduplication can match it to the pending Incident it rules out.
 */
export function placementOf(incident: Standing, place: GeocodedPlace | null, urbanArea: string | null): Placement {
  const resolved = place !== null && place.precision !== "none";
  const outside = place !== null && urbanArea === null;
  const location = resolved ? place.point : null;
  const geocodedPrecision = place?.precision ?? null;
  if (incident.status === "dismissed") return { ...incident, location, geocodedPrecision, urbanArea };
  if (outside) {
    return { location, geocodedPrecision, urbanArea, status: "dismissed", reviewReason: null, dismissalReason: "outside_urban_area" };
  }
  if (!resolved) {
    // A pending Incident keeps the doubt it already had; the location is one more thing to review.
    const reviewReason = incident.status === "pending_review" ? incident.reviewReason : "unresolved_location";
    return { location: null, geocodedPrecision, urbanArea: null, status: "pending_review", reviewReason, dismissalReason: null };
  }
  return { ...incident, location, geocodedPrecision, urbanArea };
}

/** An Incident as deduplication compares it. */
export type DedupIncident = Standing & {
  id: string;
  crimeType: CrimeType;
  occurredOn: string;
  occurredOnApproximate: boolean;
  locationText: string | null;
  neighborhood: string | null;
  localityHint: string | null;
  title: string | null;
  location: Point | null;
  geocodedPrecision: LocationPrecision | null;
  /** The Incident it may duplicate, while a reviewer has not decided. */
  possibleDuplicateOf: string | null;
};

const PRECISE: ReadonlySet<LocationPrecision | null> = new Set(["address", "intersection"]);
const RANK: Record<LocationPrecision, number> = { address: 4, intersection: 3, street: 2, neighborhood: 1, none: 0 };

/** Two candidates placed precisely, close together, on the same exact day need no model to be merged. */
export function isSureDuplicate(a: DedupIncident, b: DedupIncident, distanceMeters: number): boolean {
  return (
    a.occurredOn === b.occurredOn &&
    !a.occurredOnApproximate &&
    !b.occurredOnApproximate &&
    PRECISE.has(a.geocodedPrecision) &&
    PRECISE.has(b.geocodedPrecision) &&
    distanceMeters <= SURE_DUPLICATE_METERS
  );
}

/**
 * Whether `candidate` may be the Incident `incoming` reports again. A report that rules a crime out only
 * settles a pending one; a confirmed Incident is never dismissed by a later note.
 */
export function mayFollowUp(incoming: DedupIncident, candidate: DedupIncident): boolean {
  if (candidate.status === "dismissed") return false;
  if (incoming.status === "dismissed") return candidate.status === "pending_review" && candidate.reviewReason !== "possible_duplicate";
  return true;
}

/** The fields of the Incident that absorbs a duplicate, once it does. */
export type Merged = Standing & {
  occurredOn: string;
  occurredOnApproximate: boolean;
  locationText: string | null;
  neighborhood: string | null;
  location: Point | null;
  geocodedPrecision: LocationPrecision | null;
};

/**
 * The Incident `target` after absorbing `incoming`, a later report of it: it keeps the more precise place
 * and an exact date over an approximate one, and a pending Incident is recalculated from the new report,
 * which confirms or dismisses it. A doubt about duplicates is not settled by a report: only a reviewer does.
 */
export function merge(target: DedupIncident, incoming: DedupIncident): Merged {
  const morePrecise = RANK[incoming.geocodedPrecision ?? "none"] > RANK[target.geocodedPrecision ?? "none"] && incoming.location !== null;
  const place = morePrecise ? incoming : target;
  const date = target.occurredOnApproximate && !incoming.occurredOnApproximate ? incoming : target;
  let standing: Standing = { status: target.status, reviewReason: target.reviewReason, dismissalReason: target.dismissalReason };
  if (target.status === "pending_review" && target.reviewReason !== "possible_duplicate") {
    if (incoming.status === "confirmed") standing = { status: "confirmed", reviewReason: null, dismissalReason: null };
    if (incoming.status === "dismissed") standing = { status: "dismissed", reviewReason: null, dismissalReason: "ruled_out" };
  }
  return {
    ...standing,
    occurredOn: date.occurredOn,
    occurredOnApproximate: date.occurredOnApproximate,
    locationText: place.locationText,
    neighborhood: place.neighborhood,
    location: place.location,
    geocodedPrecision: place.geocodedPrecision,
  };
}

/**
 * Where an Incident stands once it is marked a possible duplicate: pending review. One already pending
 * keeps the doubt it had; its pointer to the other says what else to look at.
 */
export const asPossibleDuplicate = (incident: Standing): Standing => ({
  status: "pending_review",
  reviewReason: incident.status === "pending_review" ? incident.reviewReason : "possible_duplicate",
  dismissalReason: null,
});

/** What a model is asked about two candidates that are not surely the same Incident. */
export type DuplicateQuestion = { a: DedupIncident; b: DedupIncident; distanceMeters: number };

export type DuplicateVerdict = "same" | "different" | "unsure";
