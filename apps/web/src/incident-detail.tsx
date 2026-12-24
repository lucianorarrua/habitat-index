import { CRIME_TYPES, type ExportedIncident, isPrecise } from "@habitat/shared";
import { type Ref, useEffect, useId, useRef } from "react";
import { BAND_STYLE, severityBand } from "./crime-groups.ts";
import { formatDay } from "./dates.ts";
import { FloatingCard } from "./floating-card.tsx";
import { ChevronIcon } from "./icons.tsx";
import { dateText, localityText, placeParts, vehicleText } from "./text.ts";
import { IncidentTile } from "./tile.tsx";

type Props = {
  ref: Ref<HTMLElement>;
  /** The Incidents of one exact point; the detail goes from one to the next. */
  incidents: ExportedIncident[];
  index: number;
  /** Whether the filters keep it off the map, which may happen when it was reached from a Cell. */
  isFilteredOut: boolean;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onOpenNeighborhood: (incident: ExportedIncident) => void;
  back: { label: string; onBack: () => void } | undefined;
};

/** An Incident's detail, whether it has a mark on the map or not. */
export function IncidentDetail({ ref, incidents, index, isFilteredOut, onIndexChange, onClose, onOpenNeighborhood, back }: Props) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const incident = incidents[index]!;
  const { label, severity } = CRIME_TYPES[incident.crimeType];
  const band = severityBand(incident.crimeType);
  const place = placeParts(incident);
  const vehicle = vehicleText(incident);

  // Whoever uses a keyboard or a screen reader lands on what they opened. Going to the next Incident keeps
  // the focus on its button, and the title is announced instead.
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  return (
    <FloatingCard
      ref={ref}
      titleId={titleId}
      tone={band ? BAND_STYLE[band] : "bg-joint text-ink"}
      closeLabel="Cerrar el detalle"
      onClose={onClose}
      back={back}
      contentKey={incident.id}
      header={
        <>
          <IncidentTile type={incident.crimeType} size={44} />
          <p className="flex-1">
            <span className="block font-semibold">{label}</span>
            {severity === null ? "Sin gravedad asignada" : `Gravedad ${severity} de 10`}
          </p>
        </>
      }
      nav={
        incidents.length > 1 && (
          <nav className="flex shrink-0 items-center justify-between border-b border-joint px-1" aria-label="Hechos en este lugar">
            <StepButton label="Hecho anterior" turn="rotate-90" enabled={index > 0} onStep={() => onIndexChange(index - 1)} />
            <p className="font-semibold tabular-nums" aria-live="polite">
              {index + 1} de {incidents.length} hechos en este lugar
            </p>
            <StepButton label="Hecho siguiente" turn="-rotate-90" enabled={index < incidents.length - 1} onStep={() => onIndexChange(index + 1)} />
          </nav>
        )
      }
    >
      <h2 ref={title} id={titleId} tabIndex={-1} aria-live="polite" className="mb-3 text-title font-semibold text-balance outline-none">
        {incident.title}
      </h2>
      <dl className="mb-6 grid grid-cols-[5rem_1fr] gap-y-1.5">
        <dt className="text-ink-soft">Fecha</dt>
        <dd className="tabular-nums">{dateText(incident)}</dd>
        {(place.location || place.neighborhood) && (
          <>
            <dt className="text-ink-soft">Lugar</dt>
            <dd>
              {place.location}
              {place.location && place.neighborhood && ", "}
              {place.neighborhood && (
                // The room to touch it goes past the line of text, without moving the ones around it.
                <button
                  type="button"
                  className="relative text-left underline decoration-ink-soft underline-offset-3 after:absolute after:-inset-x-2 after:-inset-y-3 hover:decoration-2"
                  onClick={() => onOpenNeighborhood(incident)}
                >
                  {place.neighborhood}
                  <span className="sr-only">. Ver el barrio</span>
                </button>
              )}
            </dd>
          </>
        )}
        <dt className="text-ink-soft">Localidad</dt>
        <dd className="first-letter:uppercase">{localityText(incident)}</dd>
        {vehicle && (
          <>
            <dt className="text-ink-soft">Vehículo</dt>
            <dd className="first-letter:uppercase">{vehicle}</dd>
          </>
        )}
      </dl>
      {!isPrecise(incident.geocodedPrecision) ? (
        <p className="mb-6">Ubicación aproximada: no tiene marcador en el mapa.</p>
      ) : (
        isFilteredOut && <p className="mb-6">Los filtros lo dejan afuera del mapa.</p>
      )}
      <h3 className="mb-1 text-label font-semibold">{incident.publications.length === 1 ? "Publicación que lo cuenta" : "Publicaciones que lo cuentan"}</h3>
      <ul>
        {incident.publications.map((publication) => (
          <li key={publication.url} className="border-t border-joint">
            <a
              className="flex min-h-11 items-center justify-between gap-3 underline decoration-ink-soft hover:decoration-2"
              href={publication.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>
                {publication.source}
                <span className="sr-only"> (se abre en otra pestaña)</span>
              </span>
              <span className="tabular-nums">{formatDay(publication.publishedOn)}</span>
            </a>
          </li>
        ))}
      </ul>
    </FloatingCard>
  );
}

/** At either end it stays focusable: a button that gets `disabled` while focused drops the focus. */
const StepButton = ({ label, turn, enabled, onStep }: { label: string; turn: string; enabled: boolean; onStep: () => void }) => (
  <button
    type="button"
    className="grid size-11 place-items-center rounded-control not-aria-disabled:hover:bg-joint aria-disabled:cursor-default aria-disabled:opacity-35"
    aria-label={label}
    aria-disabled={!enabled}
    onClick={() => enabled && onStep()}
  >
    <ChevronIcon className={turn} />
  </button>
);
