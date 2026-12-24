import type { ExportedIncident } from "@habitat/shared";
import { formatDay } from "./dates.ts";

const number = new Intl.NumberFormat("es-AR");

export const formatNumber = (value: number): string => number.format(value);

/** "1 hecho", "1.500 hechos". */
export const countIncidents = (count: number): string => `${formatNumber(count)} ${count === 1 ? "hecho" : "hechos"}`;

/** The place as the visitor reads it, with the barrio when it is known; empty when the export names neither. */
export function placeText({ locationText, neighborhood }: ExportedIncident): string {
  const text = [locationText, neighborhood && `barrio ${neighborhood}`].filter(Boolean).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const dateText = ({ occurredOn, occurredOnApproximate }: ExportedIncident): string =>
  `${formatDay(occurredOn)}${occurredOnApproximate ? " (fecha aproximada)" : ""}`;
