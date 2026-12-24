import type { ExportedIncident } from "@habitat/shared";
import { type Ref, useEffect, useId, useRef } from "react";
import { FloatingCard } from "./floating-card.tsx";
import { IncidentRow } from "./incident-row.tsx";
import type { Neighborhood } from "./neighborhoods.ts";
import { countIncidents, crimeText, dateText, formatNumber, placeText } from "./text.ts";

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
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const { name, withoutMark, withMark } = neighborhood;

  useEffect(() => {
    const row = [...(list.current?.querySelectorAll<HTMLElement>("[data-incident]") ?? [])].find(({ dataset }) => dataset.incident === returningTo);
    row?.scrollIntoView({ block: "nearest" });
    (row ?? title.current)?.focus({ preventScroll: true });
    // Only on opening: from then on the focus is the visitor's.
  }, []);

  return (
    <FloatingCard
      ref={ref}
      titleId={titleId}
      tone="bg-joint text-ink"
      closeLabel="Cerrar el panel"
      onClose={onClose}
      header={
        <p className="flex-1">
          <span className="block font-semibold">Barrio</span>
          Según lo nombran las publicaciones
        </p>
      }
    >
      <h2 ref={title} id={titleId} tabIndex={-1} className="mb-3 text-title font-semibold text-balance outline-none">
        {name}
      </h2>
      <p className="mb-4 tabular-nums">
        {withoutMarkText(withoutMark.length)} {withMarkText(withMark)}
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

const withMarkText = (count: number): string =>
  count === 0
    ? "En el mapa no hay ninguno de este barrio."
    : `En el mapa ${count === 1 ? "hay 1" : `hay ${formatNumber(count)}`} de este barrio.`;
