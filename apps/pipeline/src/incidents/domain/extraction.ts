import { CRIME_TYPE_CODES, type CrimeType, LOCATION_PRECISIONS, type LocationPrecision, type Vehicle, VEHICLES } from "@habitat/shared";

export type { LocationPrecision, Provenance, Vehicle } from "@habitat/shared";
export { LOCATION_PRECISIONS, VEHICLES } from "@habitat/shared";

/** A stored Publication as the LLM stages read it: plain text, already stripped of its HTML. */
export type PublicationText = {
  url: string;
  title: string | null;
  text: string;
  /** Day the Publication came out, in Santa Fe's time (YYYY-MM-DD): relative dates resolve against it. */
  publishedOn: string;
};

/** A dismissed Incident stays stored but never reaches the map: see `DismissalReason`. */
export type IncidentStatus = "confirmed" | "pending_review" | "dismissed";

/**
 * Why an Incident is pending review (Hecho pendiente de revisión). `unknown_date` stays on one that is later
 * dismissed: its stored date is still a placeholder, so nobody may confirm it as it is.
 */
export type ReviewReason = "other_type" | "unconfirmed_cause" | "possible_duplicate" | "unresolved_location" | "unknown_date";

/**
 * Why an Incident was dismissed: it falls outside every loaded urban area, or a Publication or a
 * reviewer ruled it out (the death was an accident). Its Publication stays stored either way.
 */
export type DismissalReason = "outside_urban_area" | "ruled_out";

/** Why a Publication supports no Incident: taxonomy v1's discard reasons. */
export const DISCARD_REASONS = [
  "not_crime",
  "aggregate",
  "statistics",
  "opinion",
  "no_locatable_incident",
  "road_accident",
  "excluded_by_taxonomy",
  "other",
] as const;
export type DiscardReason = (typeof DISCARD_REASONS)[number];

/**
 * One Incident as an extractor reports it, before taxonomy v1's rules apply. `crimeType` is a plain
 * string on purpose: whatever the model answers is checked against the taxonomy here, not trusted.
 */
export type IncidentDraft = {
  crimeType: string;
  /** Absolute date of the Incident when the text gives one (YYYY-MM-DD). */
  occurredOn: string | null;
  /** Days before the Publication for a relative date ("anoche" = 1, "hoy" = 0). */
  daysBeforePublication: number | null;
  /** The date is a guess ("el fin de semana"). */
  dateApproximate: boolean;
  /** The text recalls it as something past ("tiempo atrás", the case a trial judges) and gives no day. */
  undatedPast: boolean;
  locationText: string | null;
  localityHint: string | null;
  neighborhood: string | null;
  locationPrecision: string;
  title: string;
  vehicle: string | null;
  /** Someone was wounded by a bullet. */
  gunshotWound: boolean;
  /** Between relatives, people living together, partners or former partners. */
  domestic: boolean;
  /** A drug sale point (búnker) revealed by a raid or a demolition. */
  drugSalePoint: boolean;
  /** A death whose cause is not confirmed yet (it could be an accident or a suicide). */
  unconfirmedCause: boolean;
  /** The text says that something reported earlier as a possible crime was not one (an accident, a suicide). */
  ruledOut: boolean;
};

/** An Incident after taxonomy v1's rules: what gets stored. */
export type ExtractedIncident = {
  crimeType: CrimeType;
  occurredOn: string;
  occurredOnApproximate: boolean;
  locationText: string | null;
  localityHint: string | null;
  neighborhood: string | null;
  locationPrecision: LocationPrecision;
  title: string;
  vehicle: Vehicle | null;
  status: IncidentStatus;
  reviewReason: ReviewReason | null;
  dismissalReason: DismissalReason | null;
};

/** Lesions, threats and sexual abuse between relatives or partners are not Incidents; every other type counts. */
const DOMESTIC_EXCLUDED: ReadonlySet<CrimeType> = new Set(["lesiones", "amenazas", "abuso_sexual"]);

const isCrimeType = (value: string): value is CrimeType => (CRIME_TYPE_CODES as readonly string[]).includes(value);
const isIsoDate = (value: string | null): value is string =>
  value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

function daysBefore(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

/**
 * The Incident's date: the absolute one the text gives, else the relative one resolved against the
 * Publication's day, else the Publication's day marked approximate. An Incident cannot happen after it
 * is reported, so a later date falls back to the Publication's day, approximate. One recalled as past
 * trusts only an absolute date. `unknown` says that day is
 * only a placeholder: the text recalls the Incident as past and does not date it.
 */
function resolveDate(draft: IncidentDraft, publishedOn: string): { occurredOn: string; approximate: boolean; unknown?: boolean } {
  if (isIsoDate(draft.occurredOn) && draft.occurredOn <= publishedOn) {
    return { occurredOn: draft.occurredOn, approximate: draft.dateApproximate };
  }
  if (draft.undatedPast) return { occurredOn: publishedOn, approximate: true, unknown: true };
  const days = draft.daysBeforePublication;
  if (draft.occurredOn === null && days !== null && Number.isInteger(days) && days >= 0) {
    return { occurredOn: daysBefore(publishedOn, days), approximate: draft.dateApproximate };
  }
  return { occurredOn: publishedOn, approximate: true };
}

/** Ages ("de 23 años", "(23)") are personal data: a neutral title carries none. Names are the prompt's job. */
export function neutralTitle(title: string): string {
  return title
    .replace(/,?\s*\b(?:de\s+)?\d{1,3}\s+años(?:\s+de\s+edad)?\b/gi, "")
    .replace(/\s*\(\d{1,3}\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Applies taxonomy v1's rules to what an extractor reported for one Publication: the type is closed to
 * the taxonomy (anything else is `otro`), a bullet wound is `herido_arma_fuego` unless someone died, a drug sale
 * point is `venta_estupefacientes` unless someone was killed, and domestic lesions, threats and abuse are dropped.
 *
 * A past Incident with no date stays pending review, before any other doubt, since no other review would notice
 * that its date is a placeholder; so do `otro` and a death with an unconfirmed cause. One the text rules out is
 * dismissed: kept only so that deduplication can dismiss the pending Incident it follows up.
 */
export function applyTaxonomyRules(drafts: IncidentDraft[], publishedOn: string): ExtractedIncident[] {
  return drafts.flatMap((draft): ExtractedIncident[] => {
    let crimeType: CrimeType = isCrimeType(draft.crimeType) ? draft.crimeType : "otro";
    // A búnker found while investigating a killing does not make the killing a drug sale point.
    if (draft.drugSalePoint && crimeType !== "homicidio") crimeType = "venta_estupefacientes";
    // A bullet wound outranks a robbery or lesser crime, never a homicide.
    if (draft.gunshotWound && crimeType !== "homicidio") crimeType = "herido_arma_fuego";
    if (draft.domestic && DOMESTIC_EXCLUDED.has(crimeType)) return [];

    const { occurredOn, approximate, unknown } = resolveDate(draft, publishedOn);
    const reviewReason: ReviewReason | null = unknown
      ? "unknown_date"
      : draft.ruledOut
        ? null
        : crimeType === "otro"
          ? "other_type"
          : draft.unconfirmedCause
            ? "unconfirmed_cause"
            : null;
    const precision = (LOCATION_PRECISIONS as readonly string[]).includes(draft.locationPrecision)
      ? (draft.locationPrecision as LocationPrecision)
      : "none";
    const vehicle =
      crimeType === "robo_vehiculo" && (VEHICLES as readonly string[]).includes(draft.vehicle ?? "")
        ? (draft.vehicle as Vehicle)
        : null;
    return [
      {
        crimeType,
        occurredOn,
        occurredOnApproximate: approximate,
        locationText: draft.locationText,
        localityHint: draft.localityHint,
        neighborhood: draft.neighborhood,
        locationPrecision: precision,
        title: neutralTitle(draft.title),
        vehicle,
        status: draft.ruledOut ? "dismissed" : reviewReason ? "pending_review" : "confirmed",
        reviewReason,
        dismissalReason: draft.ruledOut ? "ruled_out" : null,
      },
    ];
  });
}
