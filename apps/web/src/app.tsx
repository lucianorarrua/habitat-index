import { type ExportedIncident, type IncidentExport, isPrecise, type UrbanAreaExport } from "@habitat/shared";
import { type ReactNode, type Ref, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Attribution } from "./attribution.tsx";
import { groupOf } from "./crime-groups.ts";
import { FilterPanel } from "./filter-panel.tsx";
import { areDefault, DEFAULT_FILTERS, inPeriod, leavesTypesOut, periodText } from "./filters.ts";
import { CloseIcon } from "./icons.tsx";
import { IncidentDetail } from "./incident-detail.tsx";
import { IncidentList } from "./incident-list.tsx";
import { type BaseMapState, IncidentMap } from "./incident-map.tsx";
import { LOAD_ERROR_MESSAGE, loadIncidents } from "./incidents.ts";
import { placeKey, samePlace } from "./marks.ts";
import { countIncidents } from "./text.ts";
import { loadUrbanArea } from "./urban-area.ts";

type Load = { status: "loading" } | { status: "failed" } | { status: "ready"; data: IncidentExport };

const NONE: ExportedIncident[] = [];

export function App({ urbanArea }: { urbanArea: string }) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [area, setArea] = useState<UrbanAreaExport>();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<string>();
  // Each opening mounts a new detail, which takes the focus; going to the next Incident of the place does not.
  const [opening, setOpening] = useState(0);
  const [baseMap, setBaseMap] = useState<BaseMapState>("ok");
  const detail = useRef<HTMLElement>(null);
  const count = useRef<HTMLParagraphElement>(null);
  const filterDialog = useRef<HTMLDialogElement>(null);
  const listDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoad({ status: "loading" });
    loadIncidents(urbanArea)
      .then((data) => !cancelled && setLoad({ status: "ready", data }))
      .catch((error: unknown) => {
        // The detail is for the console; the visitor only gets the generic message.
        console.error(error);
        if (!cancelled) setLoad({ status: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [urbanArea, attempt]);

  useEffect(() => {
    let cancelled = false;
    // Without it only the polygon's credit is missing.
    loadUrbanArea(urbanArea)
      .then((loaded) => !cancelled && setArea(loaded))
      .catch(console.error);
    return () => {
      cancelled = true;
    };
  }, [urbanArea]);

  const { period, types } = filters;
  const recent = useMemo(() => (load.status === "ready" ? inPeriod(load.data.incidents, load.data.generatedAt, period) : NONE), [load, period]);
  // Only an address or an intersection gets a mark: the centre of a street or a neighborhood is not the place.
  const mappable = useMemo(() => recent.filter((incident) => isPrecise(incident.geocodedPrecision)), [recent]);
  const visible = useMemo(() => mappable.filter((incident) => types.has(incident.crimeType)), [mappable, types]);
  const withoutPlace = useMemo(
    () => recent.filter((incident) => !isPrecise(incident.geocodedPrecision) && types.has(incident.crimeType)).length,
    [recent, types],
  );

  const selected = visible.find((incident) => incident.id === selectedId);
  const siblings = useMemo(() => (selected ? samePlace(visible, selected) : NONE), [visible, selected]);

  const hasOther = useMemo(() => load.status === "ready" && load.data.incidents.some((incident) => groupOf(incident.crimeType) === "other"), [load]);

  // An Incident that the filters leave out loses its detail for good: it must not open again with them.
  useEffect(() => {
    if (selectedId && !selected) setSelectedId(undefined);
  }, [selectedId, selected]);

  const closeDetail = useCallback(() => {
    const key = selected && placeKey(selected);
    const hadFocus = detail.current?.contains(document.activeElement);
    setSelectedId(undefined);
    if (!key || !hadFocus) return;
    requestAnimationFrame(() => {
      // Its mark may be inside a cluster or out of sight: then the map itself takes the focus.
      const back = document.querySelector<HTMLElement>(`[data-place="${key}"][tabindex="0"]`) ?? document.querySelector<HTMLElement>(".maplibregl-canvas");
      back?.focus({ preventScroll: true });
    });
  }, [selected]);

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) closeDetail();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected, closeDetail]);

  const select = useCallback((incident: ExportedIncident) => {
    setSelectedId(incident.id);
    setOpening((count) => count + 1);
  }, []);
  // These buttons go away when pressed, so the focus moves to the count, which says what came of it.
  const retry = () => {
    setAttempt((previous) => previous + 1);
    count.current?.focus();
  };
  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    count.current?.focus();
  };
  const openList = () => listDialog.current?.showModal();
  const isReady = load.status === "ready";
  const generatedAt = isReady ? load.data.generatedAt : undefined;
  const panel = <FilterPanel filters={filters} onChange={setFilters} incidents={mappable} hasOther={hasOther} generatedAt={generatedAt} withoutPlace={withoutPlace} />;
  const summary = isReady ? countIncidents(visible.length) : load.status === "loading" ? "Cargando hechos…" : LOAD_ERROR_MESSAGE;

  return (
    <div className="flex h-dvh flex-col desktop:flex-row">
      <button
        type="button"
        className="on-dark sr-only z-30 bg-shell px-4 font-semibold text-surface focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:left-2 focus-visible:h-11 focus-visible:rounded-control"
        onClick={openList}
      >
        Ver los hechos como lista
      </button>

      <header className="on-dark flex shrink-0 items-center justify-between gap-3 bg-shell py-2 pr-2 pl-4 text-surface desktop:scroll-slim desktop:block desktop:h-full desktop:w-[348px] desktop:overflow-y-auto desktop:p-6">
        <div className="flex flex-col desktop:min-h-full">
          <h1 className="text-[1.25rem] leading-tight font-bold desktop:text-brand">Habitat Index</h1>
          <p ref={count} tabIndex={-1} className="text-label text-shell-muted tabular-nums desktop:mt-1 desktop:text-body" role="status">
            {summary}
            {isReady && (
              <>
                <span className="max-desktop:sr-only">{leavesTypesOut(filters) ? " con estos filtros" : " en Gran Santa Fe"}</span>, {periodText(filters)}
              </>
            )}
          </p>
          {load.status === "failed" && (
            <button type="button" className="mt-2 mb-1 h-11 self-start rounded-control bg-surface px-4 font-semibold text-shell" onClick={retry}>
              Reintentar
            </button>
          )}
          <div className="mt-6 hidden flex-1 desktop:block">{panel}</div>
        </div>
        <button type="button" className="h-11 rounded-control bg-surface px-4 font-semibold text-shell desktop:hidden" onClick={() => filterDialog.current?.showModal()}>
          Filtros
        </button>
      </header>

      <main className="relative min-h-0 flex-1">
        <IncidentMap incidents={visible} selected={selected} onSelect={select} onDismiss={closeDetail} detail={detail} onBaseMapChange={setBaseMap} />

        <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center gap-2 px-16" aria-live="polite">
          {load.status === "ready" && visible.length === 0 && (
            load.data.incidents.length === 0 ? (
              <Notice>Todavía no hay hechos para mostrar.</Notice>
            ) : (
              <Notice action={areDefault(filters) ? undefined : "Restablecer filtros"} onAction={resetFilters}>
                {withoutPlace > 0
                  ? `Hay ${countIncidents(withoutPlace)} con estos filtros, pero ${withoutPlace === 1 ? "no tiene" : "ninguno tiene"} una ubicación precisa.`
                  : "Ningún hecho coincide con estos filtros."}
              </Notice>
            )
          )}
          {baseMap === "tiles-failed" && <Notice>No pudimos cargar una parte del mapa de fondo.{isReady && " Los hechos se siguen viendo."}</Notice>}
          {baseMap === "unsupported" && (
            <Notice action="Ver como lista" onAction={openList}>
              Este navegador no puede mostrar el mapa.
            </Notice>
          )}
        </div>

        {selected && (
          <IncidentDetail
            key={opening}
            ref={detail}
            incidents={siblings}
            index={Math.max(0, siblings.findIndex((incident) => incident.id === selected.id))}
            onIndexChange={(index) => setSelectedId(siblings[index]?.id)}
            onClose={closeDetail}
          />
        )}
        <div className="hidden desktop:block">
          <Attribution source={area?.source} />
        </div>
      </main>
      <div className="desktop:hidden">
        <Attribution source={area?.source} />
      </div>

      <Sheet ref={filterDialog} title="Filtros" tone="shell" footer={isReady ? `Ver ${countIncidents(visible.length)}` : "Volver al mapa"}>
        {panel}
      </Sheet>
      <Sheet ref={listDialog} title="Hechos" tone="surface" footer="Volver al mapa">
        {isReady ? (
          <IncidentList
            incidents={visible}
            withoutPlace={withoutPlace}
            onSelect={(incident) => {
              listDialog.current?.close();
              select(incident);
            }}
          />
        ) : (
          <p>{summary}</p>
        )}
      </Sheet>
    </div>
  );
}

function Notice({ children, action, onAction }: { children: ReactNode; action?: string | undefined; onAction?: () => void }) {
  return (
    <div data-covers-map className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-4 rounded-panel bg-surface px-4 py-2 text-center shadow-float">
      <p className="py-1.5">{children}</p>
      {action && (
        <button type="button" className="h-11 rounded-control bg-shell px-4 font-semibold text-surface hover:bg-shell-deep" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}

type SheetProps = { ref: Ref<HTMLDialogElement>; title: string; tone: "shell" | "surface"; footer: string; children: ReactNode };

/** A modal sheet: the whole screen on a phone, a column at the left on a desktop. A native dialog keeps the focus inside and closes with Escape. */
function Sheet({ ref, title, tone, footer, children }: SheetProps) {
  const isShell = tone === "shell";
  return (
    <dialog ref={ref} aria-label={title} className={`h-dvh w-full desktop:w-[32rem] ${isShell ? "on-dark bg-shell text-surface" : "bg-surface"}`}>
      <div className="flex h-full flex-col">
        <form method="dialog" className="flex shrink-0 items-center justify-between py-2 pr-2 pl-4">
          <h2 className="text-title font-semibold">{title}</h2>
          <button className="grid size-11 place-items-center rounded-control" aria-label="Cerrar">
            <CloseIcon />
          </button>
        </form>
        <div className="scroll-slim flex-1 overflow-y-auto px-4 pt-2 pb-6">{children}</div>
        <form method="dialog" className={`shrink-0 p-3 ${isShell ? "bg-shell-deep" : "border-t border-joint"}`}>
          <button className={`h-12 w-full rounded-control font-semibold ${isShell ? "bg-surface text-shell" : "bg-shell text-surface"}`}>{footer}</button>
        </form>
      </div>
    </dialog>
  );
}
