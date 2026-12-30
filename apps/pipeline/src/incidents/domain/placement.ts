import { CRIME_TYPES, type CrimeType, isPrecise, type Point, precisionRank } from "@habitat/shared";
import type { DismissalReason, IncidentStatus, LocationPrecision, ReviewReason, Vehicle } from "./extraction.ts";
import { type City, neighborhoodName, normalizePlaceName, sameTown } from "./locality.ts";

/**
 * Deduplication thresholds, calibrated on the golden set's duplicate groups (see
 * docs/deduplication-calibration.md): two Incidents of the same type are duplicate candidates when they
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
    return { location, geocodedPrecision, urbanArea, ...dismissed(incident, "outside_urban_area") };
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
  /** The precision its Publication gives the place with. */
  locationPrecision: LocationPrecision;
  vehicle: Vehicle | null;
  title: string | null;
  location: Point | null;
  geocodedPrecision: LocationPrecision | null;
  urbanArea: string | null;
  /** The geocoder that placed it, from its provenance. */
  geocoder: string | null;
  /** The Incident it may duplicate, while a reviewer has not decided. */
  possibleDuplicateOf: string | null;
};

/** The confirmed standing: no doubt left, nothing ruled out. */
export const CONFIRMED: Standing = { status: "confirmed", reviewReason: null, dismissalReason: null };

/**
 * Whether a reviewer still has a doubt about duplicates on it: its review reason says so, or it points to
 * a possible duplicate (one pending for another reason keeps that reason, and the pointer).
 */
const doubtsDuplicate = (incident: Pick<DedupIncident, "reviewReason" | "possibleDuplicateOf">) =>
  incident.reviewReason === "possible_duplicate" || incident.possibleDuplicateOf !== null;

/** The standing of `incident` once dismissed: it keeps nothing of its doubts but an unknown date. */
export const dismissed = (incident: Pick<Standing, "reviewReason">, dismissalReason: DismissalReason): Standing => ({
  status: "dismissed",
  reviewReason: hasUnknownDate(incident) ? "unknown_date" : null,
  dismissalReason,
});

/** Whether its date is only a placeholder, the day of the Publication that recalls it. */
export const hasUnknownDate = (incident: Pick<DedupIncident, "reviewReason">) => incident.reviewReason === "unknown_date";

type Dated = Pick<DedupIncident, "occurredOn" | "occurredOnApproximate" | "geocodedPrecision">;

/**
 * How many pending Incidents with no place a report is compared with, the closest in date first: with no
 * distance to narrow them, each one costs a model call.
 */
export const UNLOCATED_CANDIDATES = 3;

/**
 * Whether two Incidents may lie in the same town, judged by how their Publications word it, for an
 * Incident with no place to measure: when both name a locality, they must be the same or belong to one of `cities`
 * ("Colastiné" is part of Santa Fe); one that names none may be anywhere. The model decides the rest.
 */
export const mayShareLocality = (cities: City[], a: Pick<DedupIncident, "localityHint">, b: Pick<DedupIncident, "localityHint">) =>
  a.localityHint === null || b.localityHint === null || sameTown(cities, a.localityHint, b.localityHint);

/**
 * Crime types that notes may give to one same crime, as it is told by different media or as it unfolds: a
 * wounded person who later dies, a robbery whose weapon only one note mentions.
 */
const SAME_CRIME_TYPES: CrimeType[][] = [
  ["balacera_sin_heridos", "herido_arma_fuego", "homicidio"],
  ["lesiones", "homicidio"],
  ["robo_con_lesiones", "homicidio"],
  ["robo", "robo_con_arma", "robo_con_lesiones", "entradera"],
];

/** `type` and the types another note may give the same crime. */
export const typesOfSameCrime = (type: CrimeType): CrimeType[] => [
  ...new Set([type, ...SAME_CRIME_TYPES.filter((types) => types.includes(type)).flat()]),
];

/** How many Incidents that only may be the same crime a report is compared with: each one costs a model call. */
export const LOOSE_CANDIDATES = 3;

/** Words found in many places' names, which say nothing about two of them being the same. */
const COMMON_PLACE_WORDS = new Set([
  ...["calle", "calles", "avenida", "bulevar", "pasaje", "ruta", "barrio", "zona", "ciudad", "vivienda"],
  ...["esquina", "interseccion", "inmediaciones", "altura", "entre"],
  ...["santa", "santo", "tome", "norte", "este", "oeste", "noreste", "noroeste", "sureste", "sudeste", "suroeste", "sudoeste", "villa", "localidad", "paraje"],
  ...["general", "coronel", "gobernador", "intendente", "presidente", "monsenor", "obispo", "padre", "doctor"],
  ...["casa", "casas", "viviendas", "domicilio", "departamento", "edificio", "inmueble", "propiedad", "pension", "patio", "cochera", "garaje", "terreno", "baldio", "descampado"],
  ...["sector", "conocido", "lugar", "hecho", "otro", "limite", "acceso", "cruce", "camino", "autopista", "cuadra", "cuadras", "peatonal", "puente", "terraplen", "campo", "laguna", "arroyo", "banado"],
  ...["local", "locales", "comercio", "comercios", "comercial", "negocio", "kiosco", "verduleria", "barberia", "farmacia", "supermercado", "almacen", "agencia", "banco", "fabrica", "taller", "deposito", "galpon", "obra", "construccion"],
  ...["predio", "parada", "colectivos", "colectivo", "terminal", "omnibus", "estacion", "servicio", "auto", "vehiculo", "playa", "estacionamiento"],
  ...["frente", "cerca", "cercanias", "interior", "puerta", "vereda", "sobre", "metros", "hallado", "abandonado", "abandonada"],
  ...["publica", "publico", "privado", "espacio", "municipal", "provincial", "nacional", "popular", "plaza", "parque", "club", "cancha", "futbol", "asociacion"],
  ...["hospital", "salud", "dispensario", "escuela", "jardin", "biblioteca", "iglesia", "capilla", "cementerio", "comisaria", "destacamento"],
]);

const placeWords = ({ locationText }: Pick<DedupIncident, "locationText">) =>
  normalizePlaceName(locationText ?? "")
    .split(/[^a-z0-9]+/)
    .filter((word) => /^[a-z]{4,}$/.test(word) && !COMMON_PLACE_WORDS.has(word));

/** Whether the place `text` words names the neighborhood, as whole words: "vivienda en barrio Chalet" names "Chalet". */
function namesNeighborhood(text: string | null, neighborhood: string | null): boolean {
  const spaced = (name: string) => ` ${name.split(/[^a-z0-9]+/).filter(Boolean).join(" ")} `;
  const name = spaced(neighborhoodName(neighborhood ?? ""));
  return name.trim() !== "" && spaced(normalizePlaceName(text ?? "")).includes(name);
}

/** The neighborhood a note gives, as such or in how it words the place: "vía pública, barrio Chalet". */
const neighborhoodOf = ({ neighborhood, locationText }: DedupIncident) =>
  neighborhood ?? /\b(?:barrio\s+|b\.?\s*[°º]\s*)([^,()]+)/.exec(normalizePlaceName(locationText ?? ""))?.[1] ?? null;

/** Whether each note names a neighborhood and they are not one: "Candioti" and "Candioti Sur" may be. */
function nameDifferentNeighborhoods(a: DedupIncident, b: DedupIncident): boolean {
  const [one, other] = [neighborhoodOf(a), neighborhoodOf(b)];
  return one !== null && other !== null && !namesNeighborhood(one, other) && !namesNeighborhood(other, one);
}

/**
 * Whether two notes name the same neighborhood, as such or in how they word the place, or a street in common. When they
 * name different neighborhoods, one word in common is no proof: it may be a generic one that `COMMON_PLACE_WORDS` lacks.
 */
export function namePlaceInCommon(a: DedupIncident, b: DedupIncident): boolean {
  const neighborhood = neighborhoodName(a.neighborhood ?? "");
  if (neighborhood !== "" && neighborhood === neighborhoodName(b.neighborhood ?? "")) return true;
  if (namesNeighborhood(a.locationText, b.neighborhood) || namesNeighborhood(b.locationText, a.neighborhood)) return true;
  const words = new Set(placeWords(a));
  const inCommon = new Set(placeWords(b).filter((word) => words.has(word)));
  return inCommon.size > (nameDifferentNeighborhoods(a, b) ? 1 : 0);
}

const isPlacedAt = (precision: LocationPrecision, a: DedupIncident, b: DedupIncident) =>
  a.geocodedPrecision === precision || b.geocodedPrecision === precision;

/** Whether one is placed only in its neighborhood while both notes name a place in common: how far apart they were put says nothing. */
export const sharesNamedArea = (a: DedupIncident, b: DedupIncident) => isPlacedAt("neighborhood", a, b) && namePlaceInCommon(a, b);

/**
 * How far apart two Incidents are, or `null` when either has no place (no distance is given) or when that says nothing: one placed only on its street may
 * have been put anywhere along it, or on a namesake, and so may a neighborhood (see `sharesNamedArea`).
 */
export const knownDistance = (a: DedupIncident, b: DedupIncident, distanceMeters: number | null): number | null =>
  isPlacedAt("street", a, b) || sharesNamedArea(a, b) ? null : distanceMeters;

/** Whether lying close together backs a doubt about two placed Incidents, so that it leaves both pending. */
export const isDoubtBacked = (a: DedupIncident, b: DedupIncident, distanceMeters: number): boolean =>
  distanceMeters <= DEDUP_RADIUS_METERS && knownDistance(a, b, distanceMeters) !== null;

/**
 * Whether two placed Incidents that are no candidates by type and distance may still be one crime: their types
 * may tell the same one (see `SAME_CRIME_TYPES`), and they lie close together, whatever town each note names. When
 * the distance says nothing (see `knownDistance`), the towns must not differ, and a point far away needs a place named
 * in common. Both must be confirmed, since joining them settles what crime it was.
 */
export function mayBeSameCrime(cities: City[], a: DedupIncident, b: DedupIncident, distanceMeters: number): boolean {
  if (a.status !== "confirmed" || b.status !== "confirmed") return false;
  if (!typesOfSameCrime(a.crimeType).includes(b.crimeType)) return false;
  const near = distanceMeters <= DEDUP_RADIUS_METERS;
  if (near && !isPlacedAt("street", a, b)) return true;
  if (knownDistance(a, b, distanceMeters) !== null) return false;
  return mayShareLocality(cities, a, b) && (near || namePlaceInCommon(a, b));
}

/** How many days apart two crimes that one note tells may be to be one attack: notes disagree on the day of one at night. */
export const SAME_ATTACK_DAYS = 1;

/**
 * Whether two Incidents that one note tells may be one attack: a homicide and another that may be the same crime (see
 * `mayBeSameCrime`), since one that kills a person and wounds another is one homicide. Any other two crimes of one note are two.
 */
export const mayBeSameAttack = (cities: City[], a: DedupIncident, b: DedupIncident, distanceMeters: number): boolean =>
  (a.crimeType === "homicidio" || b.crimeType === "homicidio") && mayBeSameCrime(cities, a, b, distanceMeters);

/**
 * Whether a doubt about two Incidents is worth another question, with their notes: both are on the map, or only doubts keep
 * them off it. When one has no place, no known date or was ruled out, the doubt takes neither off the map.
 */
export const isDoubtOnMap = (a: DedupIncident, b: DedupIncident): boolean =>
  [a, b].every((incident) => incident.location !== null && !hasUnknownDate(incident) && incident.status !== "dismissed");

/**
 * Whether two Incidents, one of them with no place, may be one crime. Of the same type, a pending one with no place may
 * be followed up by any report of its town; to compare it with one already on the map, or of a related type, both must
 * name a place in common, and a related type also needs that nobody doubts which crime either is.
 */
export function mayBeSameUnlocated(cities: City[], incoming: DedupIncident, candidate: DedupIncident): boolean {
  if (!mayFollowUp(incoming, candidate) || !mayShareLocality(cities, incoming, candidate)) return false;
  const sameType = incoming.crimeType === candidate.crimeType;
  if (sameType && candidate.location === null) return true;
  return namePlaceInCommon(incoming, candidate) && (sameType || (isCrimeCertain(incoming) && isCrimeCertain(candidate)));
}

/**
 * Whether any judge may be asked about two placed Incidents that may be the same crime (see `mayBeSameCrime`). When far
 * apart, or in different parts of one city, only the words of the notes tell them apart, so it takes one whose
 * mistakes were measured (see `isMeasuredJudge`).
 */
export const mayAskAnyJudge = (a: DedupIncident, b: DedupIncident, distanceMeters: number): boolean =>
  isPlacedAt("street", a, b) ? mayShareLocality([], a, b) : distanceMeters <= DEDUP_RADIUS_METERS;

/**
 * The same as `mayAskAnyJudge` when one has no place (see `mayBeSameUnlocated`): only about a pending one with no place,
 * of the same type, when the notes name no two localities, not even two of one city.
 */
export const mayAskAnyJudgeUnlocated = (incoming: DedupIncident, candidate: DedupIncident): boolean =>
  candidate.location === null && incoming.crimeType === candidate.crimeType && mayShareLocality([], incoming, candidate);

/**
 * How many more Incidents one is compared with, whatever their dates, when either date is unknown: any crime of the past may be
 * the one a note recalls, so with no cap the model calls would grow with the history.
 */
export const RECALL_CANDIDATES = 3;

/**
 * How long before the note that recalls it a crime of unknown date happened, at least. The extractor gives an approximate
 * date, not an unknown one, to a crime of the last month or so, so one known to have happened within these days is another
 * crime: "it was robbed again this week, as it was years ago".
 */
export const UNDATED_PAST_DAYS = 30;

/**
 * Whether two Incidents of the same type, at least one with an unknown date, may be one crime by where they
 * happened, whatever their dates: within `DEDUP_RADIUS_METERS` or, when no distance is known (see `knownDistance`; `null`
 * when either has no place), if their towns do not differ and both notes name a place in common.
 */
export function mayRecall(cities: City[], a: DedupIncident, b: DedupIncident, distanceMeters: number | null): boolean {
  if (a.crimeType !== b.crimeType || !(hasUnknownDate(a) || hasUnknownDate(b))) return false;
  if (distanceMeters !== null && distanceMeters <= DEDUP_RADIUS_METERS) return true;
  return knownDistance(a, b, distanceMeters) === null && mayShareLocality(cities, a, b) && namePlaceInCommon(a, b);
}

/** Two candidates placed precisely, close together, on the same exact day need no model to be merged. */
export function isSureDuplicate(a: Dated, b: Dated, distanceMeters: number): boolean {
  return (
    a.occurredOn === b.occurredOn &&
    !a.occurredOnApproximate &&
    !b.occurredOnApproximate &&
    isPrecise(a.geocodedPrecision) &&
    isPrecise(b.geocodedPrecision) &&
    distanceMeters <= SURE_DUPLICATE_METERS
  );
}

/**
 * Whether `candidate` may be the Incident `incoming` reports again. A report that rules a crime out only
 * settles a pending one; a confirmed Incident is never dismissed by a later note.
 */
export function mayFollowUp(incoming: DedupIncident, candidate: DedupIncident): boolean {
  if (candidate.status === "dismissed") return false;
  if (incoming.status === "dismissed") return candidate.status === "pending_review" && !doubtsDuplicate(candidate);
  return true;
}

/** The fields of the Incident that absorbs a duplicate, once it does. */
export type Merged = Standing & {
  crimeType: CrimeType;
  title: string | null;
  occurredOn: string;
  occurredOnApproximate: boolean;
  locationText: string | null;
  neighborhood: string | null;
  localityHint: string | null;
  locationPrecision: LocationPrecision;
  vehicle: Vehicle | null;
  location: Point | null;
  geocodedPrecision: LocationPrecision | null;
  urbanArea: string | null;
  geocoder: string | null;
  /** Null once it is no longer pending. */
  possibleDuplicateOf: string | null;
};

/** What the provenance names as the geocoder of an Incident a reviewer placed by hand. */
export const REVIEWER_GEOCODER = "reviewer";

const isPlacedByReviewer = ({ geocoder, location }: DedupIncident) => geocoder === REVIEWER_GEOCODER && location !== null;

/** The vehicle a merged Incident of type `crimeType` stores: only a vehicle theft has one, whichever report tells it. */
const mergedVehicle = (crimeType: CrimeType, target: DedupIncident, incoming: DedupIncident) =>
  crimeType === "robo_vehiculo" ? (target.vehicle ?? incoming.vehicle) : null;

/** `incident` as it stood but for its doubt about `other`: confirmed when that was all it was pending for. */
const withoutDoubtAbout = (incident: DedupIncident, other: DedupIncident): DedupIncident =>
  incident.possibleDuplicateOf === other.id
    ? { ...incident, ...(incident.reviewReason === "possible_duplicate" ? CONFIRMED : {}), possibleDuplicateOf: null }
    : incident;

/**
 * The Incident `kept` after absorbing `absorbed`, a later report of it: it keeps the place a
 * reviewer gave, even over a more precise one, or else the more precise place (its own when they tie), with the other's locality when its own report names none, an exact date over an approximate one, any date over
 * an unknown one (the earlier note's day when both are unknown), and the more severe crime type with the title that tells it, unless that type is only a guess
 * (a death whose cause is not confirmed yet). When the type it ends with is a vehicle theft it also takes the
 * vehicle that either tells; any other type has none. A pending Incident is recalculated from the new report,
 * which confirms or dismisses it. A confirmation leaves it pending while it still has no place, now for that
 * alone; a dismissal needs no place. A doubt about duplicates is not settled by a report: only a reviewer does, or
 * the merge itself when it is between the two. Each then counts as it stood without that doubt. A doubt about a third is
 * apart from the crime: whoever has it still confirms the cause or gives the date or the place that the other was waiting for, and that doubt is what is left.
 * So `kept` takes over the doubt of `absorbed` about a third when it was in doubt with `absorbed` or was waiting for that, unless it has one of its own.
 */
export function merge(kept: DedupIncident, absorbed: DedupIncident): Merged {
  // Both as they stand once their doubt about each other is settled.
  const [target, incoming] = [withoutDoubtAbout(kept, absorbed), withoutDoubtAbout(absorbed, kept)];
  const morePrecise = precisionRank(incoming.geocodedPrecision) > precisionRank(target.geocodedPrecision) && incoming.location !== null;
  const byReviewer = isPlacedByReviewer(incoming);
  const placedByIncoming = byReviewer === isPlacedByReviewer(target) ? morePrecise : byReviewer;
  const place = placedByIncoming ? incoming : target;
  const datedByIncoming = hasUnknownDate(target)
    ? !hasUnknownDate(incoming)
    : target.occurredOnApproximate && !incoming.occurredOnApproximate && !hasUnknownDate(incoming);
  // Of two notes that recall it, the earlier one says more: the crime happened before both.
  const recalledEarlier = hasUnknownDate(target) && hasUnknownDate(incoming) && incoming.occurredOn < target.occurredOn;
  const date = datedByIncoming || recalledEarlier ? incoming : target;
  const severity = ({ crimeType }: DedupIncident) => CRIME_TYPES[crimeType].severity ?? 0;
  const tellsType = incoming.status !== "dismissed" && incoming.reviewReason !== "unconfirmed_cause";
  const crime = tellsType && severity(incoming) > severity(target) ? incoming : target;
  let possibleDuplicateOf = kept.possibleDuplicateOf === absorbed.id ? incoming.possibleDuplicateOf : target.possibleDuplicateOf;
  let standing: Standing = { status: target.status, reviewReason: target.reviewReason, dismissalReason: target.dismissalReason };
  // A report pending only on its own place still confirms the crime it tells.
  const confirms = incoming.status === "confirmed" || (incoming.status === "pending_review" && incoming.reviewReason === "unresolved_location");
  // Nobody doubts the crime of one in doubt about a third either. One whose possible duplicate was dismissed is another matter: see below.
  const tellsCrime = confirms || (incoming.reviewReason === "possible_duplicate" && incoming.possibleDuplicateOf !== null);
  // Its possible duplicate was dismissed, so the doubt left is whether it is one crime: a confirmed report of it says so.
  if (target.reviewReason === "possible_duplicate" && target.possibleDuplicateOf === null && incoming.status === "confirmed") standing = CONFIRMED;
  else if (target.status === "pending_review" && (!doubtsDuplicate(target) || (tellsCrime && target.reviewReason !== "possible_duplicate"))) {
    if (confirms) {
      standing = place.location ? CONFIRMED : { status: "pending_review", reviewReason: "unresolved_location", dismissalReason: null };
    }
    // The date or the cause it was waiting for comes with whatever doubt that report still has, and whom it is about.
    else if ((hasUnknownDate(target) && datedByIncoming) || (target.reviewReason === "unconfirmed_cause" && tellsCrime)) {
      standing = incoming;
      possibleDuplicateOf ??= incoming.possibleDuplicateOf;
    }
    // Nobody doubted its crime, only where it was. A report with a doubt of its own still gives the place, and leaves its doubt about a third.
    else if (target.reviewReason === "unresolved_location" && place.location) {
      standing = CONFIRMED;
      possibleDuplicateOf ??= incoming.possibleDuplicateOf;
    }
    if (incoming.status === "dismissed") standing = dismissed(datedByIncoming ? incoming : target, "ruled_out");
  }
  if (possibleDuplicateOf !== null) standing = asPossibleDuplicate(standing);
  return {
    status: standing.status,
    reviewReason: standing.reviewReason,
    dismissalReason: standing.dismissalReason,
    crimeType: crime.crimeType,
    title: crime.title,
    occurredOn: date.occurredOn,
    occurredOnApproximate: date.occurredOnApproximate,
    locationText: place.locationText,
    neighborhood: place.neighborhood,
    localityHint: place.localityHint ?? target.localityHint ?? incoming.localityHint,
    locationPrecision: place.locationPrecision,
    vehicle: mergedVehicle(crime.crimeType, target, incoming),
    location: place.location,
    geocodedPrecision: place.geocodedPrecision,
    urbanArea: place.urbanArea,
    geocoder: place.geocoder,
    possibleDuplicateOf,
  };
}

/**
 * Whether what `kept` became after a merge has to be compared with the others again: the merge changed what decides with which ones it is
 * compared, that is, its type, its place, its date or where it stands.
 */
export const isComparedAnew = (kept: DedupIncident, merged: DedupIncident): boolean =>
  merged.crimeType !== kept.crimeType || merged.location !== kept.location || merged.occurredOn !== kept.occurredOn || merged.status !== kept.status;

/** Whether nobody doubts which crime it was: confirmed, or pending only as a possible duplicate or on its place. */
const isCrimeCertain = ({ status, reviewReason }: Standing) =>
  status === "confirmed" || (status === "pending_review" && (reviewReason === "possible_duplicate" || reviewReason === "unresolved_location"));

/**
 * The Incident `target` after a reviewer joins `incoming` into it: merged as a later report would be (see
 * `merge`), and confirmed, since the reviewer settled its doubts, unless it was dismissed or still has no place.
 * A death whose cause is not confirmed only guesses its crime: an `incoming` whose crime nobody doubts says which
 * one it was (see `isCrimeCertain`), and one whose cause is not confirmed either leaves it pending for that, since
 * joining them confirms no crime. Two whose date is unknown stay pending too: neither gives the day. A doubt of `incoming` about a third
 * is not taken over: the reviewer looks at that one on its own.
 */
export function mergeByReviewer(target: DedupIncident, incoming: DedupIncident): Merged {
  const merged = merge(target, incoming.possibleDuplicateOf === target.id ? incoming : { ...incoming, possibleDuplicateOf: null });
  if (merged.status === "dismissed" || (hasUnknownDate(target) && hasUnknownDate(incoming))) return merged;
  const isGuess = target.status === "pending_review" && target.reviewReason === "unconfirmed_cause";
  if (isGuess && incoming.status === "pending_review" && incoming.reviewReason === "unconfirmed_cause") return merged;
  const { crimeType, title } = isGuess && isCrimeCertain(incoming) ? incoming : merged;
  const standing: Standing = merged.location ? CONFIRMED : { status: "pending_review", reviewReason: "unresolved_location", dismissalReason: null };
  return { ...merged, ...standing, possibleDuplicateOf: standing.status === "pending_review" ? merged.possibleDuplicateOf : null, crimeType, title, vehicle: mergedVehicle(crimeType, target, incoming) };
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

/**
 * How much of a note the duplicate judge reads, in characters. Nine in ten of the notes it would have read on 2026-12-24 fit whole, which matters
 * because a note often recalls an old crime at its end. Two of them add some 3,500 tokens to a question at most.
 */
export const EXCERPT_CHARS = 6000;

/** The start of a note, cut between words at `EXCERPT_CHARS`, or `null` when it has no text. */
export function excerptOf(text: string): string | null {
  const whole = text.trim();
  return (whole.length <= EXCERPT_CHARS ? whole : whole.slice(0, EXCERPT_CHARS + 1).replace(/\s+\S*$/, "").slice(0, EXCERPT_CHARS)) || null;
}

/** An Incident with the start of a note that reports it, or `null` when there is none to read. */
export type RecalledIncident = DedupIncident & { excerpt: string | null };

/**
 * What a model is asked about two candidates that are not surely the same Incident: `distanceMeters` is
 * null when one of them has no place, so only the words of each report tell where it happened.
 */
export type DuplicateQuestion = { a: DedupIncident; b: DedupIncident; distanceMeters: number | null };

/**
 * What it is asked when it reads their notes too: either date is unknown and only that brings them together (see `mayRecall`), it was in doubt
 * without them (see `isDoubtOnMap`), or one note tells both (see `mayBeSameAttack`).
 */
export type RecallQuestion = DuplicateQuestion & { a: RecalledIncident; b: RecalledIncident };

export type DuplicateVerdict = "same" | "different" | "unsure";
