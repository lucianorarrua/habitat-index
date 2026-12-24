import { CRIME_TYPES, type ExportedIncident } from "@habitat/shared";
import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { countIncidents, dateText, localityText, placeText, vehicleText, withoutPlaceText } from "./text.ts";
import { IncidentTile } from "./tile.tsx";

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
          const { label, severity } = CRIME_TYPES[incident.crimeType];
          const vehicle = vehicleText(incident);
          const facts = [
            `${label}${severity === null ? "" : `, gravedad ${severity}`}`,
            vehicle && `Vehículo: ${vehicle}`,
            dateText(incident),
            placeText(incident),
            `Localidad: ${localityText(incident)}`,
          ];
          return (
            <li key={incident.id} className="border-t border-joint">
              <button type="button" className="flex w-full items-start gap-3 py-3 text-left hover:bg-joint/50" onClick={() => onSelect(incident)}>
                <IncidentTile type={incident.crimeType} size={34} />
                <span>
                  <span className="block font-semibold">{incident.title}</span>
                  <span className="text-ink-soft">{facts.filter(Boolean).join(". ")}</span>
                </span>
              </button>
            </li>
          );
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
