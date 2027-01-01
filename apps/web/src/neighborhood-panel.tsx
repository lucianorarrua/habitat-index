import type { ExportedIncident } from "@habitat/shared";
import { type Ref, useId } from "react";
import { CardTitle, FloatingCard } from "./floating-card.tsx";
import { IncidentRow } from "./incident-row.tsx";
import { type Neighborhood, UNNAMED_KEY } from "./neighborhoods.ts";
import { countIncidents, crimeText, dateText, formatNumber, placeText } from "./text.ts";
import { usePanelFocus } from "./use-panel-focus.ts";

type Props = {
  ref: Ref<HTMLElement>;
  neighborhood: Neighborhood;
  /** The Incident whose detail the visitor comes back from: the focus goes to it, not to the title. */
  returningTo: string | undefined;
  onSelect: (incident: ExportedIncident) => void;
  onClose: () => void;
};

/** A neighborhood's Incidents without a mark, which are nowhere else on the map. */
export function NeighborhoodPanel({ ref, neighborhood, returningTo, onSelect, onClose }: Props) {
  const titleId = useId();
  const { title, list } = usePanelFocus(returningTo);
  const { key, name, withoutMark, withMark } = neighborhood;
  const isUnnamed = key === UNNAMED_KEY;

  return (
    <FloatingCard
      ref={ref}
      titleId={titleId}
      tone="bg-joint text-ink"
      closeLabel="Cerrar el panel"
      onClose={onClose}
      header={
        <p className="flex-1">
          <span className="block font-semibold">{isUnnamed ? "Hechos sin marcador" : "Barrio"}</span>
          {isUnnamed ? "Las publicaciones no nombran el barrio" : "Según lo nombran las publicaciones"}
        </p>
      }
    >
      <CardTitle ref={title} id={titleId}>
        {name}
      </CardTitle>
      <p className="mb-4 tabular-nums">
        {withoutMarkText(withoutMark.length)} {!isUnnamed && withMarkText(withMark)}
      </p>
      <ul ref={list}>
        {withoutMark.map((incident) => (
          <IncidentRow
            key={incident.id}
            incident={incident}
            // The title of the panel already names the neighborhood.
            facts={[crimeText(incident), dateText(incident), placeText({ ...incident, neighborhood: null })]}
            onOpen={() => onSelect(incident)}
          />
        ))}
      </ul>
    </FloatingCard>
  );
}

const withoutMarkText = (count: number): string =>
  count === 0
    ? "Con los filtros elegidos, no hay hechos sin marcador."
    : `Con los filtros elegidos, ${countIncidents(count)} no ${count === 1 ? "tiene" : "tienen"} marcador. Su ubicación es aproximada: solo se conoce la calle o el barrio.`;

/** By their location and not by the map, whose marks may be hidden. */
const withMarkText = (count: number): string =>
  `Con ubicación precisa ${count === 0 ? "no hay ninguno" : `hay ${formatNumber(count)}`} de este barrio.`;
