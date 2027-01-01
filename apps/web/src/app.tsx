import { dayOf, type DwellingType, type ExportedIncident, type HousingCostLayerExport, isPrecise, type SecurityCell, type SecurityLayerExport } from "@habitat/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Attribution, FoldedAttribution } from "./attribution.tsx";
import { CompactLegend } from "./band-row.tsx";
import { PRICE_BANDS, SECURITY_BANDS } from "./bands.ts";
import { CellList } from "./cell-list.tsx";
import { CellPanel } from "./cell-panel.tsx";
import { cellAt, cellNamer, findCell } from "./cells.ts";
import { cellOutline } from "./chosen-on-map.ts";
import { CompactCrossLegend } from "./cross-table.tsx";
import { DataDates } from "./data-dates.tsx";
import { groupOf } from "./crime-groups.ts";
import { FilterPanel } from "./filter-panel.tsx";
import { areDefault, DEFAULT_FILTERS, inPeriod, leavesTypesOut, periodText } from "./filters.ts";
import { focusOn } from "./focus.ts";
import { type LayerView, paintBands } from "./ground-layer.ts";
import { HousingBlock } from "./housing-block.tsx";
import { HousingCellList } from "./housing-cell-list.tsx";
import { HousingCellPanel } from "./housing-cell-panel.tsx";
import { MADE_UP_PRICES_MESSAGE, noPricesMessage, PRICES_LOAD_ERROR_MESSAGE, PRICES_LOADING_MESSAGE, pricesOf, pricesTitle } from "./housing-cost-layer.ts";
import { IncidentDetail } from "./incident-detail.tsx";
import { IncidentList } from "./incident-list.tsx";
import { type BaseMapState, IncidentMap } from "./incident-map.tsx";
import { HabitabilityBlock } from "./habitability-block.tsx";
import { HabitabilityCellList } from "./habitability-cell-list.tsx";
import { HabitabilityCellPanel } from "./habitability-cell-panel.tsx";
import { CROSS_LOAD_ERROR_MESSAGE, CROSS_LOADING_MESSAGE, crossedCellsText, DEFAULT_PRICE_WEIGHT, loadOfBoth, noCrossMessage, paintCross, sourcesOfBoth } from "./habitability.ts";
import { LayerBlock } from "./layer-block.tsx";
import { type LayerName, LayerSelector } from "./layer-controls.tsx";
import { LOAD_ERROR_MESSAGE, loadIncidents } from "./incidents.ts";
import { placeKey, samePlace } from "./marks.ts";
import { NeighborhoodList } from "./neighborhood-list.tsx";
import { NeighborhoodPanel } from "./neighborhood-panel.tsx";
import { groupByNeighborhood, neighborhoodKey, UNNAMED_KEY } from "./neighborhoods.ts";
import { Notice } from "./notice.tsx";
import { backLabel, type Choice, hasColours, onIndexOn, onLayerChange, type Panel, withPanel } from "./panels.ts";
import { LAYER_LOAD_ERROR_MESSAGE, LAYER_LOADING_MESSAGE, layerMismatchMessage } from "./security-layer.ts";
import { Segments } from "./segments.tsx";
import { Sheet } from "./sheet.tsx";
import { countIncidents } from "./text.ts";
import { loadUrbanArea } from "./urban-area.ts";
import { type Load, useExport } from "./use-export.ts";
import { HousingZonePanel, ZonePanel } from "./zone-panel.tsx";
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

/** What the compact legend calls the prices of each type of dwelling. */
const COMPACT_PRICES_TITLE: Record<DwellingType, string> = { all: "Venta, US$ por m²", house: "Casas, US$ por m²", apartment: "Departamentos, US$ por m²" };

/** What the page says around the map with each Layer. */
const LAYER_TEXTS: Record<LayerName, { map: string; opensList: string; list: string; sheet: string }> = {
  security: { map: "Mapa de hechos", opensList: "Ver los hechos como lista", list: "Hechos", sheet: "Capa y filtros" },
  housing: { map: "Mapa de precios", opensList: "Ver los precios como lista", list: "Costo de vivienda", sheet: "Leyenda" },
  habitability: { map: "Mapa de hechos y precios", opensList: "Ver hechos y precios como lista", list: "Habitabilidad", sheet: "Puntaje y leyenda" },
};

type Props = {
  urbanArea: string;
  layer: Load<SecurityLayerExport>;
  onReloadLayer: () => void;
  /** The housing cost Layer; `undefined` when it was never exported, and then there is no Layer to choose. */
  housing: Load<HousingCostLayerExport> | undefined;
  onReloadHousing: () => void;
};

export function App({ urbanArea, layer, onReloadLayer, housing, onReloadHousing }: Props) {
  const [load, reload] = useExport(loadIncidents, urbanArea);
  // Without it only the polygon's credit is missing.
  const [area] = useExport(loadUrbanArea, urbanArea);
  const [chosenLayer, setChosenLayer] = useState<LayerName>("security");
  const [dwellingType, setDwellingType] = useState<DwellingType>("all");
  const [priceWeight, setPriceWeight] = useState(DEFAULT_PRICE_WEIGHT);
  const [showsLayer, setShowsLayer] = useState(true);
  const [layerView, setLayerView] = useState<LayerView>("cells");
  const [showsMarks, setShowsMarks] = useState(true);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [choice, setChoice] = useState<Choice>({});
  const { panel } = choice;
  const setPanel = useCallback((next: Panel | undefined) => setChoice((current) => withPanel(current, next)), []);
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

  const showsPrices = housing !== undefined && chosenLayer === "housing";
  const prices = showsPrices && housing.status === "ready" ? housing.data : undefined;
  /** The two Layers crossed, while the habitability one is chosen. */
  const crossLoad = useMemo(() => (housing !== undefined && chosenLayer === "habitability" ? loadOfBoth(layer, housing) : undefined), [chosenLayer, layer, housing]);
  const crossed = crossLoad?.status === "ready" ? crossLoad.data : undefined;
  const showsSecurity = !showsPrices && !crossLoad;
  const shownLayer: LayerName = showsSecurity ? "security" : chosenLayer;
  const texts = LAYER_TEXTS[shownLayer];
  const priceMap = useMemo(() => prices && pricesOf(prices, dwellingType), [prices, dwellingType]);
  const security = showsSecurity && layer.status === "ready" ? layer.data : undefined;
  /** The Layer chosen for the ground, once it is loaded, and whether it is on: only the security one can be turned off. */
  const ground = useMemo(
    () => (crossed ? paintCross(crossed) : priceMap ? paintBands(priceMap, PRICE_BANDS) : security && paintBands(security, SECURITY_BANDS)),
    [crossed, priceMap, security],
  );
  const isGroundOn = !showsSecurity || showsLayer;

  const { period, types } = filters;
  const recent = useMemo(() => (load.status === "ready" ? inPeriod(load.data.incidents, load.data.generatedAt, period) : NONE), [load, period]);
  // Only an address or an intersection gets a mark: the centre of a street or a neighborhood is not the place.
  const mappable = useMemo(() => recent.filter((incident) => isPrecise(incident.geocodedPrecision)), [recent]);
  const visible = useMemo(() => mappable.filter((incident) => types.has(incident.crimeType)), [mappable, types]);
  /** The ones that pass the filters, with a mark or without. */
  const filtered = useMemo(() => recent.filter((incident) => types.has(incident.crimeType)), [recent, types]);
  const withoutPlace = filtered.length - visible.length;
  const { neighborhoods, unnamed } = useMemo(() => groupByNeighborhood(load.status === "ready" ? load.data.incidents : NONE, filtered), [load, filtered]);

  const nameOfSecurityCell = useMemo(() => cellNamer(load.status === "ready" ? load.data.incidents : NONE, neighborhoods), [load, neighborhoods]);

  /** The same place is the same Cell in every Layer, and only the Incidents that count in it tell where it is. */
  const nameOfCell = useCallback(
    (h3: string) => {
      const known = layer.status === "ready" ? findCell(layer.data, h3) : undefined;
      return known ? nameOfSecurityCell(known) : null;
    },
    [layer, nameOfSecurityCell],
  );

  /** The Cell whose panel is open, the one tapped to open a Zone, or the one the open Incident was reached from. */
  const chosenH3 = panel?.kind === "cell" || panel?.kind === "zone" ? panel.h3 : panel?.kind === "incident" && panel.from?.kind === "cell" ? panel.from.h3 : undefined;
  const cell = useMemo(() => (chosenH3 && security ? findCell(security, chosenH3) : undefined), [chosenH3, security]);
  const pricedCell = useMemo(() => (chosenH3 && priceMap ? findCell(priceMap, chosenH3) : undefined), [chosenH3, priceMap]);
  const crossedCell = useMemo(() => (chosenH3 && crossed ? findCell(crossed, chosenH3) : undefined), [chosenH3, crossed]);
  const zone = useMemo(() => (panel?.kind === "zone" && ground ? findZone(ground, panel.h3) : undefined), [panel, ground]);
  /** What stays marked on the map. */
  const outline = useMemo(() => (zone ? zoneOutline(zone) : chosenH3 ? cellOutline(chosenH3) : undefined), [zone, chosenH3]);

  // The Incidents of a Cell explain its colour, which does not depend on the filters.
  const reachable = chosenH3 && load.status === "ready" ? load.data.incidents : filtered;
  const selected = panel?.kind === "incident" ? reachable.find((incident) => incident.id === panel.id) : undefined;
  const selectedMark = selected && visible.includes(selected) ? selected : undefined;
  // Without a precise place, sharing a point only means sharing the centre of a street or a neighborhood.
  const siblings = useMemo(() => (selectedMark ? samePlace(visible, selectedMark) : selected ? [selected] : NONE), [visible, selected, selectedMark]);
  const neighborhood = panel?.kind !== "neighborhood" ? undefined : panel.key === UNNAMED_KEY ? unnamed : neighborhoods.find(({ key }) => key === panel.key);

  const hasOther = useMemo(() => load.status === "ready" && load.data.incidents.some((incident) => groupOf(incident.crimeType) === "other"), [load]);

  /** Without the data of the Layer a chosen Cell has no panel, but it is still the chosen one: for when they load, or for another Layer. */
  const isWaitingForData = !showsSecurity && !ground;
  // An Incident that the filters leave out loses its detail for good: it must not open again with them.
  const isGone = panel !== undefined && !selected && !neighborhood && !zone && !(panel.kind === "cell" && (cell ?? pricedCell ?? crossedCell ?? isWaitingForData));
  useEffect(() => {
    if (isGone) setPanel(undefined);
  }, [isGone, setPanel]);

  /** Shows a panel in the card, in place of the one that was there. */
  const open = useCallback((next: Panel) => {
    setPanel(next);
    setOpening((count) => count + 1);
  }, [setPanel]);

  const closePanel = useCallback(() => {
    const hadFocus = card.current?.contains(document.activeElement);
    setPanel(undefined);
    if (!hadFocus) return;
    // What was reached from a Cell gives the focus back to what opened the Cell.
    const selectors = selectedMark && !chosenH3 ? [markOf(selectedMark)] : returnTo.current;
    requestAnimationFrame(() => focusOn(selectors));
  }, [selectedMark, chosenH3, setPanel]);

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
    const tapped = isGroundOn && ground ? cellAt(ground, coordinates) : undefined;
    const isChosen = tapped !== undefined && (zone ? zone.cells.includes(tapped.h3) : tapped.h3 === chosenH3);
    if (!tapped || isChosen) return closePanel();
    returnTo.current = [];
    open({ kind: layerView === "zones" && ground && findZone(ground, tapped.h3) ? "zone" : "cell", h3: tapped.h3 });
  };
  /**
   * Changes what is chosen because of a control and not through `open`: the visitor asked for another view and not for a
   * panel, so neither the map nor the focus moves.
   */
  const replaceChoice = (next: Choice) => {
    const control = document.activeElement as HTMLElement | null;
    setChoice(next);
    if (!card.current?.contains(control)) requestAnimationFrame(() => control?.focus({ preventScroll: true }));
  };
  /** A chosen Zone, which only its own Layer, type of dwelling and view draw, becomes the Cell that was tapped. A Cell stays. */
  const leaveZone = () => {
    if (panel?.kind === "zone") replaceChoice(withPanel(choice, { kind: "cell", h3: panel.h3 }));
  };
  const changeView = (view: LayerView) => {
    setLayerView(view);
    if (view === "cells") leaveZone();
  };
  const changeDwellingType = (type: DwellingType) => {
    setDwellingType(type);
    leaveZone();
  };
  /** What is chosen on the ground is the same place in every Layer. The Incidents and the neighborhoods are only of the security one. */
  const changeLayer = (next: LayerName) => {
    setChosenLayer(next);
    replaceChoice(onLayerChange(choice, chosenH3, hasColours(next, showsLayer, layer.status)));
  };
  /** Without the Layer there is no colour to explain: its Cell goes away with it, and an Incident reached from it stays on its own. */
  const toggleLayer = (isOn: boolean) => {
    setShowsLayer(isOn);
    // While the Layer is not loaded there is no panel to show, so the Cell keeps waiting.
    if (isOn && layer.status === "ready") return replaceChoice(onIndexOn(choice));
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
    onReloadLayer();
    // The sheet of a phone covers the count, so there the focus goes to the Layer's own checkbox.
    const sheet = filterDialog.current;
    (sheet?.open ? sheet.querySelector<HTMLElement>("[data-layer-block] input") : count.current)?.focus();
  };
  /** The sheet of a phone covers the summary, so there the focus goes to what says how the Layer is. */
  const focusOnLayerStatus = () => {
    const sheet = filterDialog.current;
    (sheet?.open ? sheet.querySelector<HTMLElement>("[data-layer-status]") : count.current)?.focus();
  };
  const retryPrices = () => {
    onReloadHousing();
    focusOnLayerStatus();
  };
  const retryCross = () => {
    if (layer.status === "failed") onReloadLayer();
    if (housing?.status === "failed") onReloadHousing();
    focusOnLayerStatus();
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
  const openListedCell = (h3: string) => {
    listDialog.current?.close();
    // Its panel explains a colour: the map shows it again.
    if (showsSecurity) setShowsLayer(true);
    returnTo.current = ["[data-opens-list]"];
    open({ kind: "cell", h3 });
  };
  /** From the ranking. On a phone it is in the sheet, which covers the map, and only the button that opens it can take the focus back. */
  const openRankedCell = (h3: string) => {
    filterDialog.current?.close();
    returnTo.current = [`[data-ranked="${h3}"]`, "[data-opens-filters]"];
    open({ kind: "cell", h3 });
  };
  const openList = () => listDialog.current?.showModal();
  const isReady = load.status === "ready";
  const generatedAt = isReady ? load.data.generatedAt : undefined;
  const incidentsStillShown = isReady && showsMarks ? " Los hechos se siguen viendo." : "";
  const layerFailure = LAYER_LOAD_ERROR_MESSAGE + incidentsStillShown;
  const layerMismatch = layer.status === "ready" ? layerMismatchMessage(layer.data, generatedAt) : undefined;
  const layerSources = crossed ? sourcesOfBoth(crossed) : ((showsPrices ? prices : security)?.sources ?? []);
  const sources = [...(area.status === "ready" ? [area.data.source] : []), ...layerSources];
  const credits = { sources, layer: shownLayer, prices: prices ?? crossed?.housing };
  const summary = isReady ? countIncidents(visible.length) : load.status === "loading" ? "Cargando hechos…" : LOAD_ERROR_MESSAGE;
  const layerStatus = layer.status === "loading" ? LAYER_LOADING_MESSAGE : LAYER_LOAD_ERROR_MESSAGE;
  /** The Cells of the other Layers take their names from the Incidents that count in the security index. */
  const namesStatus = layer.status !== "ready" ? layerStatus : isReady ? undefined : summary;
  const controls = crossLoad ? (
    <HabitabilityBlock
      load={crossLoad}
      priceWeight={priceWeight}
      onPriceWeightChange={setPriceWeight}
      nameOf={nameOfCell}
      namesStatus={namesStatus}
      chosen={chosenH3}
      onSelect={openRankedCell}
      onRetryNames={load.status === "failed" ? reload : undefined}
      onRetry={retryCross}
    />
  ) : showsPrices ? (
    <HousingBlock layer={housing} type={dwellingType} onTypeChange={changeDwellingType} view={layerView} onViewChange={changeView} onRetry={retryPrices} />
  ) : (
    <div className="flex min-h-full flex-col gap-4">
      <LayerBlock
        layer={layer}
        isOn={showsLayer}
        onToggle={toggleLayer}
        view={layerView}
        onViewChange={changeView}
        failure={layerFailure}
        mismatch={layerMismatch}
        onRetry={retryLayer}
      />
      <FilterPanel
        showsMarks={showsMarks}
        onShowsMarksChange={setShowsMarks}
        filters={filters}
        onChange={setFilters}
        incidents={mappable}
        hasOther={hasOther}
        hasData={isReady}
        withoutPlace={withoutPlace}
        onOpenWithoutPlace={openNeighborhoods}
      />
    </div>
  );
  const noPrices = prices && noPricesMessage(prices.byDwellingType[dwellingType], dwellingType);
  const pricesSummary = prices ? pricesTitle(prices) : housing?.status === "failed" ? PRICES_LOAD_ERROR_MESSAGE : PRICES_LOADING_MESSAGE;
  const noCross = crossed && noCrossMessage(crossed);
  const crossSummary = crossed ? crossedCellsText(crossed) : crossLoad?.status === "failed" ? CROSS_LOAD_ERROR_MESSAGE : CROSS_LOADING_MESSAGE;

  return (
    <div className="flex h-dvh flex-col desktop:flex-row">
      <button
        type="button"
        data-opens-list
        className="on-dark sr-only z-30 bg-shell px-4 font-semibold text-surface focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:left-2 focus-visible:h-11 focus-visible:rounded-control"
        onClick={openList}
      >
        {texts.opensList}
      </button>

      <header className="on-dark flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-shell py-2 pr-2 pl-4 text-surface desktop:scroll-slim desktop:block desktop:h-full desktop:w-[348px] desktop:overflow-y-auto desktop:p-6">
        <div className="contents desktop:flex desktop:min-h-full desktop:flex-col">
          <div className="flex min-w-0 flex-1 flex-col desktop:flex-none">
            <h1 className="text-[1.25rem] leading-tight font-bold desktop:text-brand">Habitat Index</h1>
            <p ref={count} tabIndex={-1} className="text-label text-shell-muted tabular-nums desktop:mt-1 desktop:text-body" role="status">
              {showsPrices ? pricesSummary : crossLoad ? crossSummary : summary}
              {isReady && showsSecurity && (
                <>
                  <span className="max-desktop:sr-only">{leavesTypesOut(filters) ? " con estos filtros" : " en Gran Santa Fe"}</span>, {periodText(filters)}
                </>
              )}
            </p>
            {load.status === "failed" && showsSecurity && (
              <button type="button" className="mt-2 mb-1 h-11 self-start rounded-control bg-surface px-4 font-semibold text-shell" onClick={retry}>
                Reintentar
              </button>
            )}
          </div>
          <button type="button" data-opens-filters className="h-11 shrink-0 rounded-control bg-surface px-3 font-semibold text-shell desktop:hidden" onClick={openFilters}>
            {texts.sheet}
          </button>
          <DataDates
            scannedOn={isReady ? load.data.scannedOn : undefined}
            readOn={housing?.status === "ready" ? housing.data.readOn : undefined}
            today={dayOf(new Date().toISOString())}
          />
          {housing && (
            // Under the name on an upright phone, on its same line on one lying down, whose map has no height to spare.
            <div className="basis-full pr-2 small-lying:w-64 small-lying:basis-auto small-lying:pr-0 beside:basis-auto beside:pr-0 max-desktop:beside:w-72 desktop:mt-5">
              <LayerSelector value={chosenLayer} onChange={changeLayer} />
            </div>
          )}
          <div className={`${housing ? "mt-5" : "mt-6"} hidden flex-1 desktop:block`}>{controls}</div>
        </div>
      </header>

      <main className="relative min-h-0 flex-1">
        <IncidentMap
          incidents={visible}
          showsMarks={showsMarks && showsSecurity}
          title={texts.map}
          layerName={shownLayer}
          layer={ground}
          showsLayer={isGroundOn}
          layerView={crossLoad ? "cells" : layerView}
          selected={selectedMark}
          onSelect={select}
          cell={chosenH3}
          opening={opening}
          outline={outline}
          onTap={tapMap}
          detail={card}
          onBaseMapChange={setBaseMap}
        />

        {/* A card at the side leaves the notices the rest of the map: they end where it starts, by its width and its margin. */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center gap-2 px-16 ${isOpen ? "beside:pr-2 max-desktop:beside:right-[380px] desktop:right-[396px]" : ""}`}
          aria-live="polite"
        >
          {load.status === "ready" && showsMarks && showsSecurity && visible.length === 0 && (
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
          {baseMap === "tiles-failed" && <Notice>No pudimos cargar una parte del mapa de fondo.{showsSecurity && incidentsStillShown}</Notice>}
          {/* On a desktop, the panel says it. */}
          {layer.status === "failed" && showsLayer && showsSecurity && (
            <div className="desktop:hidden">
              <Notice action="Reintentar" onAction={retryLayer}>
                {layerFailure}
              </Notice>
            </div>
          )}
          {layerMismatch && showsLayer && showsSecurity && (
            <div className="desktop:hidden">
              <Notice>{layerMismatch}</Notice>
            </div>
          )}
          {(prices ?? crossed?.housing)?.listingSource === "synthetic" && <Notice>{MADE_UP_PRICES_MESSAGE}</Notice>}
          {showsPrices && housing.status === "failed" && (
            <div className="desktop:hidden">
              <Notice action="Reintentar" onAction={retryPrices}>
                {PRICES_LOAD_ERROR_MESSAGE}
              </Notice>
            </div>
          )}
          {crossLoad?.status === "failed" && (
            <div className="desktop:hidden">
              <Notice action="Reintentar" onAction={retryCross}>
                {CROSS_LOAD_ERROR_MESSAGE}
              </Notice>
            </div>
          )}
          {(noPrices ?? noCross) && (
            <div className="desktop:hidden">
              <Notice>{noPrices ?? noCross}</Notice>
            </div>
          )}
          {baseMap === "unsupported" && (
            <Notice action="Ver como lista" onAction={openList}>
              Este navegador no puede mostrar el mapa.
            </Notice>
          )}
        </div>

        {ground && isGroundOn && !noPrices && !noCross && baseMap !== "unsupported" && (
          // On a small phone lying down, beside the zoom buttons: under the Layer selector, the map is too low for one over the other.
          <div className={`absolute bottom-3 left-3 z-10 desktop:hidden ${housing ? "small-lying:left-16" : ""}`}>
            {/* A sheet from the bottom takes its place; a card at the side does not. */}
            <div className={isOpen ? "hidden beside:block" : ""}>
              {crossed && <CompactCrossLegend onOpen={openFilters} />}
              {priceMap && (
                <CompactLegend
                  title={COMPACT_PRICES_TITLE[dwellingType]}
                  bandScale={priceMap.parameters.bandScale}
                  look={PRICE_BANDS}
                  lowest="Más bajo"
                  highest="Más alto"
                  opens="Ver la leyenda"
                  onOpen={openFilters}
                />
              )}
              {security && (
                <CompactLegend
                  title="Índice de seguridad"
                  bandScale={security.parameters.bandScale}
                  look={SECURITY_BANDS}
                  lowest="Menos hechos"
                  highest="Más"
                  opens="Ver la leyenda, la capa y los filtros"
                  onOpen={openFilters}
                />
              )}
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
            back={panel.from && { label: backLabel(panel.from), onBack: () => open({ ...panel.from!, returningTo: panel.id }) }}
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
        {zone && panel?.kind === "zone" && prices && (
          <HousingZonePanel key={opening} ref={card} zone={zone} layer={prices} type={dwellingType} onOpenCell={() => open({ kind: "cell", h3: panel.h3 })} onClose={closePanel} />
        )}
        {pricedCell && panel?.kind === "cell" && prices && (
          <HousingCellPanel key={opening} ref={card} cell={pricedCell} name={nameOfCell(pricedCell.h3)} layer={prices} type={dwellingType} onClose={closePanel} />
        )}
        {crossed && crossedCell && panel?.kind === "cell" && (
          <HabitabilityCellPanel key={opening} ref={card} cell={crossedCell} name={nameOfCell(crossedCell.h3)} crossed={crossed} priceWeight={priceWeight} onClose={closePanel} />
        )}
        {zone && panel?.kind === "zone" && security && (
          <ZonePanel key={opening} ref={card} zone={zone} layer={security} onOpenCell={() => open({ kind: "cell", h3: panel.h3 })} onClose={closePanel} />
        )}
        {cell && panel?.kind === "cell" && security && (
          <CellPanel
            key={opening}
            ref={card}
            cell={cell}
            name={nameOfSecurityCell(cell)}
            layer={security}
            incidents={isReady ? load.data.incidents : undefined}
            incidentsStatus={summary}
            returningTo={panel.returningTo}
            onSelect={(incident) => open({ kind: "incident", id: incident.id, from: panel })}
            onClose={closePanel}
          />
        )}
        <Attribution {...credits} />
      </main>
      <FoldedAttribution {...credits} />

      <Sheet ref={filterDialog} title={texts.sheet} tone="shell" onClose={onFiltersClosed} footer={isReady && showsMarks && showsSecurity ? `Ver ${countIncidents(visible.length)}` : "Volver al mapa"}>
        {controls}
      </Sheet>
      <Sheet ref={listDialog} title={showsSecurity && listView === "index" ? "Índice de seguridad" : texts.list} tone="surface" footer="Volver al mapa">
        {crossLoad ? (
          crossed ? (
            <HabitabilityCellList crossed={crossed} priceWeight={priceWeight} nameOf={nameOfCell} namesStatus={namesStatus} onSelect={openListedCell} />
          ) : (
            <p>{crossSummary}</p>
          )
        ) : showsPrices ? (
          prices ? (
            <HousingCellList layer={prices} type={dwellingType} onTypeChange={changeDwellingType} nameOf={nameOfCell} namesStatus={namesStatus} onSelect={openListedCell} />
          ) : (
            <p>{pricesSummary}</p>
          )
        ) : (
          <>
            <div className="mb-4">
              <Segments legend="Qué muestra la lista" hidesLegend options={LIST_VIEWS} value={listView} onChange={setListView} tone="surface" />
            </div>
            {listView === "index" ? (
              layer.status === "ready" ? (
                <CellList layer={layer.data} nameOf={nameOfSecurityCell} incidentsStatus={isReady ? undefined : summary} onSelect={({ h3 }: SecurityCell) => openListedCell(h3)} />
              ) : (
                <p>{layerStatus}</p>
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
          </>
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
