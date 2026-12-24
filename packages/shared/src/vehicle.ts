/** What was stolen in a `robo_vehiculo` Incident (Vehículo robado). */
export const VEHICLES = ["car", "motorcycle"] as const;
export type Vehicle = (typeof VEHICLES)[number];
