import type { CrimeType, Point } from "@habitat/shared";

/** A specific crime (Hecho) that happened at a given time and place. */
export type Incident = { id: string; crimeType: CrimeType; occurredOn: string; coordinates: Point };

export type NewIncident = Omit<Incident, "id">;
