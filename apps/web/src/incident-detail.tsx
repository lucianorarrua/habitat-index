import { CRIME_TYPES, type ExportedIncident } from "@habitat/shared";
import { type Ref, useEffect, useId, useRef } from "react";
import { BAND_STYLE, severityBand } from "./crime-groups.ts";
import { formatDay } from "./dates.ts";
import { ChevronIcon, CloseIcon } from "./icons.tsx";
import { dateText, localityText, placeText, vehicleText } from "./text.ts";
import { IncidentTile } from "./tile.tsx";

type Props = {
  ref: Ref<HTMLElement>;
  /** The Incidents of one exact point; the detail goes from one to the next. */
  incidents: ExportedIncident[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
};

/** An Incident's detail: a card beside the map, or a sheet from the bottom on an upright phone. It never blocks the map. */
export function IncidentDetail({ ref, incidents, index, onIndexChange, onClose }: Props) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const incident = incidents[index]!;
  const { label, severity } = CRIME_TYPES[incident.crimeType];
  const band = severityBand(incident.crimeType);
  const place = placeText(incident);
  const vehicle = vehicleText(incident);

  // Whoever uses a keyboard or a screen reader lands on what they opened. Going to the next Incident keeps
  // the focus on its button, and the title is announced instead.
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    // In braces: `scrollTo` returns a promise in recent browsers, which React would take for a cleanup.
    body.current?.scrollTo(0, 0);
  }, [incident.id]);

  return (
    <section
      ref={ref}
      aria-labelledby={titleId}
      data-covers-map
      className="detail-in absolute inset-x-0 bottom-0 z-20 flex max-h-[60%] flex-col overflow-hidden rounded-t-panel bg-surface shadow-float beside:left-auto beside:bottom-auto beside:w-[372px] beside:rounded-panel max-desktop:beside:top-2 max-desktop:beside:right-2 max-desktop:beside:max-h-[calc(100%-1rem)] desktop:top-6 desktop:right-6 desktop:max-h-[calc(100%-5rem)]"
    >
      <div className={`flex items-center gap-3 py-3 pr-2 pl-4 max-desktop:beside:py-1 ${band ? BAND_STYLE[band] : "bg-joint text-ink"}`}>
        <IncidentTile type={incident.crimeType} size={44} />
        <p className="flex-1">
          <span className="block font-semibold">{label}</span>
          {severity === null ? "Sin gravedad asignada" : `Gravedad ${severity} de 10`}
        </p>
        <button type="button" className="grid size-11 shrink-0 place-items-center rounded-control hover:bg-ink/15" aria-label="Cerrar el detalle" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>

      {incidents.length > 1 && (
        <nav className="flex shrink-0 items-center justify-between border-b border-joint px-1" aria-label="Hechos en este lugar">
          <StepButton label="Hecho anterior" turn="rotate-90" enabled={index > 0} onStep={() => onIndexChange(index - 1)} />
          <p className="font-semibold tabular-nums" aria-live="polite">
            {index + 1} de {incidents.length} hechos en este lugar
          </p>
          <StepButton label="Hecho siguiente" turn="-rotate-90" enabled={index < incidents.length - 1} onStep={() => onIndexChange(index + 1)} />
        </nav>
      )}

      <div ref={body} className="scroll-slim overflow-y-auto p-4 desktop:p-5">
        <h2 ref={title} id={titleId} tabIndex={-1} aria-live="polite" className="mb-3 text-title font-semibold text-balance outline-none">
          {incident.title}
        </h2>
        <dl className="mb-6 grid grid-cols-[5rem_1fr] gap-y-1.5">
          <dt className="text-ink-soft">Fecha</dt>
          <dd className="tabular-nums">{dateText(incident)}</dd>
          {place && (
            <>
              <dt className="text-ink-soft">Lugar</dt>
              <dd>{place}</dd>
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
      </div>
    </section>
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
