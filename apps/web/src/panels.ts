/** The neighborhood (Barrio) panel. `returningTo` is the Incident whose detail the visitor comes back from. */
export type NeighborhoodPanel = { kind: "neighborhood"; key: string; returningTo?: string | undefined };

/** A Cell's panel. `returningTo` as in the neighborhood's. */
export type CellPanel = { kind: "cell"; h3: string; returningTo?: string | undefined };

/** The panels that list Incidents, and that the detail of one of them can go back to. */
export type ListPanel = NeighborhoodPanel | CellPanel;

/** An Incident's detail. `from` is the panel that opened it; none when it was the map or the list. */
export type IncidentPanel = { kind: "incident"; id: string; from?: ListPanel | undefined };

/** What the floating card shows: one thing at a time (DESIGN.md, "Layout"). */
export type Panel = IncidentPanel | ListPanel;

export const BACK_LABEL: Record<ListPanel["kind"], string> = { neighborhood: "Volver al barrio", cell: "Volver al hexágono" };
