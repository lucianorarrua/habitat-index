import type { ExportedIncident } from "@habitat/shared";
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

/** The place as the visitor reads it, with the neighborhood when it is known; empty when the export names neither. */
export function placeText({ locationText, neighborhood }: ExportedIncident): string {
  const text = [locationText, neighborhood && `barrio ${neighborhood}`].filter(Boolean).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const dateText = ({ occurredOn, occurredOnApproximate }: ExportedIncident): string =>
  `${formatDay(occurredOn)}${occurredOnApproximate ? " (fecha aproximada)" : ""}`;
