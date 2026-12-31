import { CRIME_TYPES, type ExportedIncident, type Vehicle } from "@habitat/shared";
import { formatDay } from "./dates.ts";
import { NEIGHBORHOOD_PREFIX, neighborhoodKey } from "./neighborhoods.ts";

const number = new Intl.NumberFormat("es-AR");

export const formatNumber = (value: number): string => number.format(value);

const decimal = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** A weighted sum, or what an Incident contributes to one: "7,2", and never a 0 for something that counts. */
export const formatSum = (value: number): string => (value < 0.05 ? "menos de 0,1" : decimal.format(value));

/** "7,2 a 50,1", or only one of them when both read the same. */
export function sumRangeText(lowest: number, highest: number): string {
  const [from, to] = [formatSum(lowest), formatSum(highest)];
  return from === to ? from : `${from} a ${to}`;
}

/** "2,3 km²". */
export const formatArea = (km2: number): string => `${decimal.format(km2)} km²`;

/** How the interface counts Cells: "1 hexágono", "12 hexágonos". */
export const countCells = (count: number): string => `${formatNumber(count)} ${count === 1 ? "hexágono" : "hexágonos"}`;

/** "1 hecho", "1.500 hechos". */
export const countIncidents = (count: number): string => `${formatNumber(count)} ${count === 1 ? "hecho" : "hechos"}`;

/** Says how many of the Incidents that a Cell lists are not in the Incidents export, which may be from another date. */
export const missingIncidentsText = (count: number): string =>
  count === 1
    ? "Falta 1 en la lista: el índice lo cuenta, pero no está en los datos actuales de hechos."
    : `Faltan ${formatNumber(count)} en la lista: el índice los cuenta, pero no están en los datos actuales de hechos.`;

/** Says how many Incidents that pass the filters have no mark, and are not in the list either; empty when there are none. */
export function withoutPlaceText(count: number, missingFrom: string): string {
  if (count === 0) return "";
  return `${count === 1 ? "Hay 1 más que no está" : `Hay ${formatNumber(count)} más que no están`} ${missingFrom} porque solo se conoce la calle o el barrio.`;
}

const neighborhoodText = (name: string): string => (NEIGHBORHOOD_PREFIX.test(name) ? name.trim() : `barrio ${name}`);

const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The place in its two parts, to be read one after the other; each is empty when the export does not name it. */
export function placeParts({ locationText, neighborhood }: ExportedIncident): { location: string; neighborhood: string } {
  const location = capitalized(locationText ?? "");
  const name = neighborhoodKey(neighborhood) ? neighborhoodText(neighborhood!) : "";
  return { location, neighborhood: location ? name : capitalized(name) };
}

/** The place as the visitor reads it, with the neighborhood when it is known; empty when the export names neither. */
export function placeText(incident: ExportedIncident): string {
  const { location, neighborhood } = placeParts(incident);
  return [location, neighborhood].filter(Boolean).join(", ");
}

/** "Robo, gravedad 5". */
export function crimeText({ crimeType }: ExportedIncident): string {
  const { label, severity } = CRIME_TYPES[crimeType];
  return `${label}${severity === null ? "" : `, gravedad ${severity}`}`;
}

/** What stands for something no Publication tells, so that a gap is never read as a fact. */
const UNKNOWN = "sin dato";

const VEHICLE_LABEL: Record<Vehicle, string> = { car: "auto", motorcycle: "moto" };

/** The town the Publications name, or that none does. */
export const localityText = ({ locality }: ExportedIncident): string => locality ?? UNKNOWN;

/** What was stolen in a vehicle theft, or that no Publication says it; `null` for any other crime type. */
export const vehicleText = ({ crimeType, vehicle }: ExportedIncident): string | null =>
  crimeType === "robo_vehiculo" ? (vehicle ? VEHICLE_LABEL[vehicle] : UNKNOWN) : null;

export const dateText = ({ occurredOn, occurredOnApproximate }: ExportedIncident): string =>
  `${formatDay(occurredOn)}${occurredOnApproximate ? " (fecha aproximada)" : ""}`;

/** What every view of the security Layer calls a Cell with insufficient data that has some Incident in it. */
export const UNCOMPARED_INCIDENTS_TEXT = "Hubo hechos, faltan datos para compararlo";
