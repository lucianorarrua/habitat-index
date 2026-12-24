import { type ExportedIncident, isPrecise, type SecurityCell } from "@habitat/shared";
import { type ReactNode, type Ref, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Attribution } from "./attribution.tsx";
import { CellList } from "./cell-list.tsx";
import { CellPanel } from "./cell-panel.tsx";
import { cellAt, cellNamer, findCell } from "./cells.ts";
import { cellOutline } from "./chosen-on-map.ts";
import { groupOf } from "./crime-groups.ts";
import { FilterPanel } from "./filter-panel.tsx";
import { areDefault, DEFAULT_FILTERS, inPeriod, leavesTypesOut, periodText } from "./filters.ts";
import { CloseIcon } from "./icons.tsx";
import { IncidentDetail } from "./incident-detail.tsx";
import { IncidentList } from "./incident-list.tsx";
import { type BaseMapState, IncidentMap } from "./incident-map.tsx";
import { LayerBlock } from "./layer-block.tsx";
import { CompactLegend } from "./layer-legend.tsx";
import { LOAD_ERROR_MESSAGE, loadIncidents } from "./incidents.ts";
import { placeKey, samePlace } from "./marks.ts";
import { NeighborhoodList } from "./neighborhood-list.tsx";
import { NeighborhoodPanel } from "./neighborhood-panel.tsx";
import { groupByNeighborhood, neighborhoodKey } from "./neighborhoods.ts";
import { BACK_LABEL, type Panel } from "./panels.ts";
import { LAYER_LOAD_ERROR_MESSAGE, LAYER_LOADING_MESSAGE, type LayerView, loadSecurityLayer } from "./security-layer.ts";
import { Segments } from "./segments.tsx";
import { countIncidents } from "./text.ts";
import { loadUrbanArea } from "./urban-area.ts";
import { useExport } from "./use-export.ts";
import { ZonePanel } from "./zone-panel.tsx";
import { findZone, zoneOutline } from "./zones.ts";

/** What the list without the map shows (DESIGN.md, "Acceso sin mapa"). */
const LIST_VIEWS = [
  { value: "incidents", label: "Hechos" },
  { value: "index", label: "Índice" },
] as const;
type ListView = (typeof LIST_VIEWS)[number]["value"];

const NONE: ExportedIncident[] = [];

/** The mark of an Incident, while the visitor can see it: it may be inside a cluster or out of sight. */
const markOf = (incident: ExportedIncident) => `[data-place="${placeKey(incident)}"][tabindex="0"]`;

/** The buttons that lead to the list of neighborhoods: its own on a desktop, the one of the filters on a phone. */
const NEIGHBORHOODS_BUTTONS = ["[data-opens-neighborhoods]", "[data-opens-filters]"];

/** Puts the focus on the first of these that can be seen or, with none, on the map. */
export function focusOn(selectors: string[]) {
  const back = [...selectors, ".maplibregl-canvas"].flatMap((selector) => [...document.querySelectorAll<HTMLElement>(selector)]).find((element) => element.checkVisibility());
  back?.focus({ preventScroll: true });
}

export function App({ urbanArea }: { urbanArea: string }) {
  const [load, reload] = useExport(loadIncidents, urbanArea);
  const [layer, reloadLayer] = useExport(loadSecurityLayer, urbanArea);
  // Without it only the polygon's credit is missing.
  const [area] = useExport(loadUrbanArea, urbanArea);
  const [showsLayer, setShowsLayer] = useState(true);
  const [layerView, setLayerView] = useState<LayerView>("cells");
  const [showsMarks, setShowsMarks] = useState(true);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [panel, setPanel] = useState<Panel>();
  // Each opening mounts a new card, which takes the focus; going to the next Incident of the place does not.
  const [opening, setOpening] = useState(0);
  const [listView, setListView] = useState<ListView>("incidents");
  const [baseMap, setBaseMap] = useState<BaseMapState>("ok");
  const card = useRef<HTMLElement>(null);
  /** Where the focus goes when the card closes: what opened it, in order of preference. */
  const returnTo = useRef<string[]>([]);
  const count = useRef<HTMLParagraphElement>(null);
  const filterDialog = useRef<HTMLDialogElement>(null);
  const listDialog = useRef<HTMLDialogElement>(null);
  const neighborhoodsDialog = useRef<HTMLDialogElement>(null);

  const { period, types } = filters;
  const recent = useMemo(() => (load.status === "ready" ? inPeriod(load.data.incidents, load.data.generatedAt, period) : NONE), [load, period]);
  // Only an address or an intersection gets a mark: the centre of a street or a neighborhood is not the place.
  const mappable = useMemo(() => recent.filter((incident) => isPrecise(incident.geocodedPrecision)), [recent]);
  const visible = useMemo(() => mappable.filter((incident) => types.has(incident.crimeType)), [mappable, types]);
  /** The ones that pass the filters, with a mark or without. */
  const filtered = useMemo(() => recent.filter((incident) => types.has(incident.crimeType)), [recent, types]);
  const withoutPlace = filtered.length - visible.length;
  const { neighborhoods, unnamed } = useMemo(() => groupByNeighborhood(load.status === "ready" ? load.data.incidents : NONE, filtered), [load, filtered]);

  const nameOfCell = useMemo(() => cellNamer(load.status === "ready" ? load.data.incidents : NONE, neighborhoods), [load, neighborhoods]);

  /** The Cell whose panel is open, the one tapped to open a Zone, or the one the open Incident was reached from. */
  const chosenH3 = panel?.kind === "cell" || panel?.kind === "zone" ? panel.h3 : panel?.kind === "incident" && panel.from?.kind === "cell" ? panel.from.h3 : undefined;
  const cell = useMemo(() => (chosenH3 && layer.status === "ready" ? findCell(layer.data, chosenH3) : undefined), [chosenH3, layer]);
  const zone = useMemo(() => (panel?.kind === "zone" && layer.status === "ready" ? findZone(layer.data, panel.h3) : undefined), [panel, layer]);
  /** What stays marked on the map. */
  const outline = useMemo(() => (zone ? zoneOutline(zone) : chosenH3 ? cellOutline(chosenH3) : undefined), [zone, chosenH3]);

  // The Incidents of a Cell explain its colour, which does not depend on the filters.
  const reachable = chosenH3 && load.status === "ready" ? load.data.incidents : filtered;
  const selected = panel?.kind === "incident" ? reachable.find((incident) => incident.id === panel.id) : undefined;
  const selectedMark = selected && visible.includes(selected) ? selected : undefined;
  // Without a precise place, sharing a point only means sharing the centre of a street or a neighborhood.
  const siblings = useMemo(() => (selectedMark ? samePlace(visible, selectedMark) : selected ? [selected] : NONE), [visible, selected, selectedMark]);
  const neighborhood = panel?.kind === "neighborhood" ? neighborhoods.find(({ key }) => key === panel.key) : undefined;

  const hasOther = useMemo(() => load.status === "ready" && load.data.incidents.some((incident) => groupOf(incident.crimeType) === "other"), [load]);

  // An Incident that the filters leave out loses its detail for good: it must not open again with them.
  const isGone = panel !== undefined && !selected && !neighborhood && !zone && !(panel.kind === "cell" && cell);
  useEffect(() => {
    if (isGone) setPanel(undefined);
  }, [isGone]);

  /** Shows a panel in the card, in place of the one that was there. */
  const open = useCallback((next: Panel) => {
    setPanel(next);
    setOpening((count) => count + 1);
  }, []);

  const closePanel = useCallback(() => {
    const hadFocus = card.current?.contains(document.activeElement);
    setPanel(undefined);
    if (!hadFocus) return;
    // What was reached from a Cell gives the focus back to what opened the Cell.
    const selectors = selectedMark && !chosenH3 ? [markOf(selectedMark)] : returnTo.current;
    requestAnimationFrame(() => focusOn(selectors));
  }, [selectedMark, chosenH3]);

  const isOpen = panel !== undefined;
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // While the methodology page is open, the map waits under it as it was, panel included.
      const isHidden = !card.current?.checkVisibility({ visibilityProperty: true });
      if (event.key === "Escape" && !isHidden && !document.querySelector("dialog[open]")) closePanel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, closePanel]);

  /**
   * What a tap on the map opens, or Enter on its cross: the Cell there or, in that view, its Zone if it has one. A
   * second one on what is chosen closes it, and so does one outside the urban area.
   */
  const tapMap = (coordinates: [number, number]) => {
    const tapped = showsLayer && layer.status === "ready" ? cellAt(layer.data, coordinates) : undefined;
    const isChosen = tapped !== undefined && (zone ? zone.cells.includes(tapped.h3) : tapped.h3 === chosenH3);
    if (!tapped || isChosen) return closePanel();
    returnTo.current = [];
    open({ kind: layerView === "zones" && tapped.band !== null ? "zone" : "cell", h3: tapped.h3 });
  };
  /** The map stays where it is. A chosen Cell stays chosen; a Zone, which only its own view draws, becomes the Cell that was tapped. */
  const changeView = (view: LayerView) => {
    setLayerView(view);
    if (view !== "cells" || panel?.kind !== "zone") return;
    // Not through `open`: the visitor asked for a view and not for a panel, so neither the map nor the focus moves.
    const option = document.activeElement as HTMLElement | null;
    setPanel({ kind: "cell", h3: panel.h3 });
    if (!card.current?.contains(option)) requestAnimationFrame(() => option?.focus({ preventScroll: true }));
  };
  /** Without the Layer there is no colour to explain: its Cell goes away with it, and an Incident reached from it stays on its own. */
  const toggleLayer = (isOn: boolean) => {
    setShowsLayer(isOn);
    if (isOn || !chosenH3) return;
    setPanel(panel?.kind === "incident" ? { ...panel, from: undefined } : undefined);
  };

  const select = useCallback((incident: ExportedIncident) => open({ kind: "incident", id: incident.id }), [open]);
  /** From an Incident's detail, by the name of its neighborhood. */
  const openNeighborhoodOf = (incident: ExportedIncident) => {
    if (selectedMark) returnTo.current = [markOf(selectedMark)];
    open({ kind: "neighborhood", key: neighborhoodKey(incident.neighborhood) });
  };
  const openNeighborhoods = () => {
    // One sheet at a time, so that closing this one always leads to the map.
    filterDialog.current?.close();
    neighborhoodsDialog.current?.showModal();
  };
  // These buttons go away when pressed, so the focus moves to the count, which says what came of it.
  const retry = () => {
    reload();
    count.current?.focus();
  };
  const retryLayer = () => {
    reloadLayer();
    // The sheet of a phone covers the count, so there the focus goes to the Layer's own checkbox.
    const sheet = filterDialog.current;
    (sheet?.open ? sheet.querySelector<HTMLElement>("[data-layer-block] input") : count.current)?.focus();
  };
  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    count.current?.focus();
  };
  const openFilters = () => filterDialog.current?.showModal();
  /** The compact legend that opened the sheet goes away with the Layer: the button of the bar takes the focus then. */
  const onFiltersClosed = () => {
    if (document.activeElement === document.body) focusOn(["[data-opens-filters]"]);
  };
  const openListedCell = ({ h3 }: SecurityCell) => {
    listDialog.current?.close();
    // Its panel explains a colour: the map shows it again.
    setShowsLayer(true);
    returnTo.current = ["[data-opens-list]"];
    open({ kind: "cell", h3 });
  };
  const openList = () => listDialog.current?.showModal();
  const isReady = load.status === "ready";
  const generatedAt = isReady ? load.data.generatedAt : undefined;
  const incidentsStillShown = isReady && showsMarks ? " Los hechos se siguen viendo." : "";
  const layerFailure = LAYER_LOAD_ERROR_MESSAGE + incidentsStillShown;
  const sources = [...(area.status === "ready" ? [area.data.source] : []), ...(layer.status === "ready" ? layer.data.sources : [])];
  const controls = (
    <div className="flex min-h-full flex-col gap-4">
      <LayerBlock layer={layer} isOn={showsLayer} onToggle={toggleLayer} view={layerView} onViewChange={changeView} failure={layerFailure} onRetry={retryLayer} />
      <FilterPanel
        showsMarks={showsMarks}
        onShowsMarksChange={setShowsMarks}
        filters={filters}
        onChange={setFilters}
        incidents={mappable}
        hasOther={hasOther}
        generatedAt={generatedAt}
        withoutPlace={withoutPlace}
        onOpenWithoutPlace={openNeighborhoods}
      />
    </div>
  );
  const summary = isReady ? countIncidents(visible.length) : load.status === "loading" ? "Cargando hechos…" : LOAD_ERROR_MESSAGE;

  return (
    <div className="flex h-dvh flex-col desktop:flex-row">
      <button
        type="button"
        data-opens-list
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
          <div className="mt-6 hidden flex-1 desktop:block">{controls}</div>
        </div>
        <button type="button" data-opens-filters className="h-11 shrink-0 rounded-control bg-surface px-4 font-semibold text-shell desktop:hidden" onClick={openFilters}>
          Capa y filtros
        </button>
      </header>

      <main className="relative min-h-0 flex-1">
        <IncidentMap
          incidents={visible}
          showsMarks={showsMarks}
          layer={layer.status === "ready" ? layer.data : undefined}
          showsLayer={showsLayer}
          layerView={layerView}
          selected={selectedMark}
          onSelect={select}
          cell={chosenH3}
          opening={opening}
          outline={outline}
          onTap={tapMap}
          detail={card}
          onBaseMapChange={setBaseMap}
        />

        <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center gap-2 px-16" aria-live="polite">
          {load.status === "ready" && showsMarks && visible.length === 0 && (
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
          {baseMap === "tiles-failed" && <Notice>No pudimos cargar una parte del mapa de fondo.{incidentsStillShown}</Notice>}
          {/* On a desktop, the panel says it. */}
          {layer.status === "failed" && showsLayer && (
            <div className="desktop:hidden">
              <Notice action="Reintentar" onAction={retryLayer}>
                {layerFailure}
              </Notice>
            </div>
          )}
          {baseMap === "unsupported" && (
            <Notice action="Ver como lista" onAction={openList}>
              Este navegador no puede mostrar el mapa.
            </Notice>
          )}
        </div>

        {layer.status === "ready" && showsLayer && baseMap !== "unsupported" && (
          <div className="absolute bottom-3 left-3 z-10 desktop:hidden">
            {/* A sheet from the bottom takes its place; a card at the side does not. */}
            <div className={isOpen ? "hidden beside:block" : ""}>
              <CompactLegend parameters={layer.data.parameters} onOpen={openFilters} />
            </div>
          </div>
        )}

        {selected && panel?.kind === "incident" && (
          <IncidentDetail
            key={opening}
            ref={card}
            incidents={siblings}
            index={Math.max(0, siblings.findIndex((incident) => incident.id === selected.id))}
            isFilteredOut={!filtered.includes(selected)}
            onIndexChange={(index) => setPanel({ ...panel, id: siblings[index]!.id })}
            onClose={closePanel}
            onOpenNeighborhood={openNeighborhoodOf}
            back={panel.from && { label: BACK_LABEL[panel.from.kind], onBack: () => open({ ...panel.from!, returningTo: panel.id }) }}
          />
        )}
        {neighborhood && panel?.kind === "neighborhood" && (
          <NeighborhoodPanel
            key={opening}
            ref={card}
            neighborhood={neighborhood}
            returningTo={panel.returningTo}
            onSelect={(incident) => open({ kind: "incident", id: incident.id, from: panel })}
            onClose={closePanel}
          />
        )}
        {zone && panel?.kind === "zone" && layer.status === "ready" && (
          <ZonePanel key={opening} ref={card} zone={zone} layer={layer.data} onOpenCell={() => open({ kind: "cell", h3: panel.h3 })} onClose={closePanel} />
        )}
        {cell && panel?.kind === "cell" && layer.status === "ready" && (
          <CellPanel
            key={opening}
            ref={card}
            cell={cell}
            name={nameOfCell(cell)}
            layer={layer.data}
            incidents={isReady ? load.data.incidents : undefined}
            incidentsStatus={summary}
            returningTo={panel.returningTo}
            onSelect={(incident) => open({ kind: "incident", id: incident.id, from: panel })}
            onClose={closePanel}
          />
        )}
        <div className="hidden desktop:block">
          <Attribution sources={sources} />
        </div>
      </main>
      <div className="desktop:hidden">
        <Attribution sources={sources} />
      </div>

      <Sheet ref={filterDialog} title="Capa y filtros" tone="shell" onClose={onFiltersClosed} footer={isReady && showsMarks ? `Ver ${countIncidents(visible.length)}` : "Volver al mapa"}>
        {controls}
      </Sheet>
      <Sheet ref={listDialog} title={listView === "index" ? "Índice de seguridad" : "Hechos"} tone="surface" footer="Volver al mapa">
        <div className="mb-4">
          <Segments legend="Qué muestra la lista" hidesLegend options={LIST_VIEWS} value={listView} onChange={setListView} tone="surface" />
        </div>
        {listView === "index" ? (
          layer.status === "ready" ? (
            <CellList layer={layer.data} nameOf={nameOfCell} incidentsStatus={isReady ? undefined : summary} onSelect={openListedCell} />
          ) : (
            <p>{layer.status === "loading" ? LAYER_LOADING_MESSAGE : LAYER_LOAD_ERROR_MESSAGE}</p>
          )
        ) : isReady ? (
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
      <Sheet ref={neighborhoodsDialog} title="Hechos sin marcador" tone="surface" footer="Volver al mapa">
        <NeighborhoodList
          neighborhoods={neighborhoods}
          unnamed={unnamed}
          onSelect={({ key }) => {
            neighborhoodsDialog.current?.close();
            returnTo.current = NEIGHBORHOODS_BUTTONS;
            open({ kind: "neighborhood", key });
          }}
        />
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

type SheetProps = { ref: Ref<HTMLDialogElement>; title: string; tone: "shell" | "surface"; footer: string; onClose?: () => void; children: ReactNode };

/** A modal sheet: the whole screen on a phone, a column at the left on a desktop. A native dialog keeps the focus inside and closes with Escape. */
function Sheet({ ref, title, tone, footer, onClose, children }: SheetProps) {
  const isShell = tone === "shell";
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className={`h-dvh w-full desktop:w-[32rem] ${isShell ? "on-dark bg-shell text-surface" : "bg-surface"}`}>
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
