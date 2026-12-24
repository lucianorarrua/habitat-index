import type { ExportedIncident, Vehicle } from "@habitat/shared";
import { formatDay } from "./dates.ts";

const number = new Intl.NumberFormat("es-AR");

export const formatNumber = (value: number): string => number.format(value);

/** "1 hecho", "1.500 hechos". */
export const countIncidents = (count: number): string => `${formatNumber(count)} ${count === 1 ? "hecho" : "hechos"}`;

/** Says how many Incidents that pass the filters have no mark, and are not in the list either; empty when there are none. */
export function withoutPlaceText(count: number, missingFrom: string): string {
  if (count === 0) return "";
  return `${count === 1 ? "Hay 1 más que no está" : `Hay ${formatNumber(count)} más que no están`} ${missingFrom} porque solo se conoce la calle o el barrio.`;
}

/** Whether a neighborhood's name already says it is one: "Barrio Sur" or "B° Sur", but not "Barriolandia". */
const SAYS_NEIGHBORHOOD = /^\s*(?:barrio(?!\p{L})|b\.?\s*[°º])/iu;

const neighborhoodText = (name: string): string => (SAYS_NEIGHBORHOOD.test(name) ? name.trim() : `barrio ${name}`);

/** The place as the visitor reads it, with the neighborhood when it is known; empty when the export names neither. */
export function placeText({ locationText, neighborhood }: ExportedIncident): string {
  const text = [locationText, neighborhood && neighborhoodText(neighborhood)].filter(Boolean).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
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
