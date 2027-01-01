import type { LayerName } from "./layer-controls.tsx";
import { UNNAMED_KEY } from "./neighborhoods.ts";
import type { Load } from "./use-export.ts";

/** The neighborhood (Barrio) panel. `returningTo` is the Incident whose detail the visitor comes back from. */
export type NeighborhoodPanelState = { kind: "neighborhood"; key: string; returningTo?: string | undefined };

/** A Cell's panel. `returningTo` as in the neighborhood's. */
export type CellPanelState = { kind: "cell"; h3: string; returningTo?: string | undefined };

/** The panels that list Incidents, and that the detail of one of them can go back to. */
export type ListPanel = NeighborhoodPanelState | CellPanelState;

/** A Zone's panel. It keeps the Cell that was tapped, which tells the Zone, and is what is left chosen on going back to hexagons. */
export type ZonePanelState = { kind: "zone"; h3: string };

/** An Incident's detail. `from` is the panel that opened it; none when it was the map or the list. */
export type IncidentPanelState = { kind: "incident"; id: string; from?: ListPanel | undefined };

/** What the floating card shows: one thing at a time (DESIGN.md, "Layout"). */
export type Panel = IncidentPanelState | ZonePanelState | ListPanel;

export function backLabel(panel: ListPanel): string {
  if (panel.kind === "cell") return "Volver al hexágono";
  return panel.key === UNNAMED_KEY ? "Volver a los hechos" : "Volver al barrio";
}

/**
 * Whether a Layer has colours on the map, which is what a Cell's panel explains: the security one, only when it is on
 * and loaded. The others cannot be turned off, and a Cell stays the chosen one while they load.
 */
export const hasColours = (layer: LayerName, isSecurityOn: boolean, security: Load<unknown>["status"]): boolean => layer !== "security" || (isSecurityOn && security === "ready");

/** What the visitor chose: the panel that is open, if any, and the Cell that waits without one. */
export type Choice = {
  panel?: Panel | undefined;
  /** The Cell that was chosen on leaving another Layer for the security one, when that one is off or not loaded: it has no colour to explain. */
  waitingCell?: string | undefined;
};

/** Another panel, or none, in place of the open one. The Cell that waits is forgotten, unless there was nothing to close. */
export const withPanel = (choice: Choice, panel: Panel | undefined): Choice => (panel || choice.panel ? { panel } : choice);

/** On turning the security index on, there is a colour to explain again: the Cell that waits gets its panel. */
export const onIndexOn = (choice: Choice): Choice => (choice.waitingCell ? { panel: { kind: "cell", h3: choice.waitingCell } } : choice);

/**
 * On changing the Layer, what is chosen on the ground is the same place in the other one, and the rest closes. `cell` is
 * the chosen one, and `explainsColour` tells whether the next Layer has colours (`hasColours`): if it does not, the Cell waits with no panel.
 */
export function onLayerChange({ panel, waitingCell }: Choice, cell: string | undefined, explainsColour: boolean): Choice {
  const kept = panel ? cell : waitingCell;
  if (!kept) return {};
  return explainsColour ? { panel: { kind: "cell", h3: kept } } : { waitingCell: kept };
}
