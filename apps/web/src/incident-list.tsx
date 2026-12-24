import type { ExportedIncident } from "@habitat/shared";
import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { IncidentRow } from "./incident-row.tsx";
import { countIncidents, crimeText, dateText, localityText, placeText, vehicleText, withoutPlaceText } from "./text.ts";

const PAGE = 50;

type Props = {
  incidents: ExportedIncident[];
  /** How many Incidents pass the filters but have no precise place, so the list leaves them out as the map does. */
  withoutPlace: number;
  onSelect: (incident: ExportedIncident) => void;
};

/** The filtered Incidents without the map, latest first: the way in for whoever cannot use a map. */
export function IncidentList({ incidents, withoutPlace, onSelect }: Props) {
  const [shown, setShown] = useState(PAGE);
  const list = useRef<HTMLUListElement>(null);
  const sorted = useMemo(() => [...incidents].sort((a, b) => b.occurredOn.localeCompare(a.occurredOn)), [incidents]);

  // The button moves down, or goes away with the last page: the focus goes on to the first Incident it brought.
  const showMore = () => {
    flushSync(() => setShown(shown + PAGE));
    list.current?.children[shown]?.querySelector("button")?.focus();
  };

  return (
    <>
      <p className="mb-2 text-ink-soft">
        {countIncidents(incidents.length)} con los filtros elegidos, del más reciente al más antiguo. {withoutPlaceText(withoutPlace, "en el mapa ni en esta lista")}
      </p>
      <ul ref={list}>
        {sorted.slice(0, shown).map((incident) => {
          const vehicle = vehicleText(incident);
          const facts = [
            crimeText(incident),
            vehicle && `Vehículo: ${vehicle}`,
            dateText(incident),
            placeText(incident),
            `Localidad: ${localityText(incident)}`,
          ];
          return <IncidentRow key={incident.id} incident={incident} facts={facts} onOpen={() => onSelect(incident)} />;
        })}
      </ul>
      {shown < sorted.length && (
        <button type="button" className="mt-3 h-11 w-full rounded-control bg-shell font-semibold text-surface hover:bg-shell-deep" onClick={showMore}>
          Mostrar más hechos
        </button>
      )}
    </>
  );
}
