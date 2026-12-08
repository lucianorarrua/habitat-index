import type { CrimeType, Point } from "@habitat/shared";
import type { LocationPrecision } from "./extraction.ts";

/** A Publication that supports an Incident, as the export lists it: no headline, which may name people. */
export type SupportingPublication = { url: string; source: string; publishedOn: string };

/** A confirmed Incident (Hecho) of an urban area, with what the map shows of it. */
export type ExportableIncident = {
  id: string;
  crimeType: CrimeType;
  occurredOn: string;
  occurredOnApproximate: boolean;
  title: string;
  locationText: string | null;
  neighborhood: string | null;
  /** The precision the geocoder reached: only an address or an intersection gets a marker. */
  locationPrecision: LocationPrecision;
  coordinates: Point;
  publications: SupportingPublication[];
};
