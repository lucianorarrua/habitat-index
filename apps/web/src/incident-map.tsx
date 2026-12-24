import { CRIME_TYPES, type ExportedIncident, type SecurityLayerExport } from "@habitat/shared";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SEVERITY_BANDS, severityOf } from "./crime-groups.ts";
import { useLayerOnMap } from "./layer-on-map.ts";
import { BASE_MAP_SOURCE, MAP_STYLE, MARK_ROOM_IMAGE, MARK_ROOM_IMAGE_SIZE, MARK_ROOM_SOURCE } from "./map-style.ts";
import { type Bounds, type Mark, markIndex, placeKey, samePlace } from "./marks.ts";
import type { LayerView } from "./security-layer.ts";
import { countIncidents, dateText, placeText } from "./text.ts";
import { ClusterTile, clusterLook, PlaceTile } from "./tile.tsx";

// MapLibre looks for its worker next to its own module, where Vite neither serves nor bundles it; without
// it no tile of the base map is drawn.
maplibregl.setWorkerUrl(workerUrl);

/** Santa Fe and Santo Tomé, the built-up part of the urban area. */
const HOME: [number, number, number, number] = [-60.775, -31.69, -60.655, -31.565];

const LOCALE = {
  "Map.Title": "Mapa de hechos",
  "Marker.Title": "Marcador",
  "NavigationControl.ZoomIn": "Acercar",
  "NavigationControl.ZoomOut": "Alejar",
};

const SELECTED_SIZE = 46;
const TILE_SIZE = 27; // 24px of tile plus its light joint.
const SHARED_SIZE = 34;

const MAX_ZOOM = 18;

export type BaseMapState = "ok" | "tiles-failed" | "unsupported";

/** `bounds` goes past what the visitor sees by a margin. */
type View = { bounds: Bounds; zoom: number };

type ClusterMark = Extract<Mark, { kind: "cluster" }>;

type Props = {
  incidents: ExportedIncident[];
  /** Whether the Incidents have their marks. Without them, only the one whose detail is open keeps its own. */
  showsMarks: boolean;
  /** The security Layer, once it is loaded. */
  layer: SecurityLayerExport | undefined;
  showsLayer: boolean;
  layerView: LayerView;
  /** The Incident whose detail is open. */
  selected: ExportedIncident | undefined;
  onSelect: (incident: ExportedIncident) => void;
  onDismiss: () => void;
  /** The open detail, which covers part of the map: the chosen mark is kept clear of it. */
  detail: RefObject<HTMLElement | null>;
  onBaseMapChange: (state: BaseMapState) => void;
};

export function IncidentMap({ incidents, showsMarks, layer, showsLayer, layerView, selected, onSelect, onDismiss, detail, onBaseMapChange }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map>();
  const [hasStyle, setHasStyle] = useState(false);
  const [view, setView] = useState<View>();

  // The map is created once, so its listeners read the latest callbacks from here.
  const callbacks = useRef({ onDismiss, onBaseMapChange });
  useEffect(() => {
    callbacks.current = { onDismiss, onBaseMapChange };
  });

  useEffect(() => {
    let created: maplibregl.Map;
    try {
      created = new maplibregl.Map({
        container: container.current!,
        style: MAP_STYLE,
        bounds: HOME,
        minZoom: 9,
        maxZoom: MAX_ZOOM,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        locale: LOCALE,
        // The page shows its own credits, always in full.
        attributionControl: false,
      });
    } catch (error) {
      // No WebGL: the list still works.
      console.error(error);
      callbacks.current.onBaseMapChange("unsupported");
      return;
    }
    created.touchZoomRotate.disableRotation();
    created.keyboard.disableRotation();
    created.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");

    const updateView = () => {
      const bounds = created.getBounds();
      const [west, south, east, north] = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
      const [width, height] = [east - west, north - south];
      // A margin around the view, so that a short drag finds its marks already there.
      setView({
        bounds: [west - width / 4, south - height / 4, east + width / 4, north + height / 4],
        zoom: created.getZoom(),
      });
    };
    let level = Math.floor(created.getZoom());
    created.on("moveend", updateView);
    created.on("zoom", () => {
      const next = Math.floor(created.getZoom());
      if (next === level) return;
      level = next;
      updateView();
    });
    created.once("style.load", () => {
      const side = MARK_ROOM_IMAGE_SIZE;
      created.addImage(MARK_ROOM_IMAGE, { width: side, height: side, data: new Uint8Array(side * side * 4) });
      setHasStyle(true);
    });
    created.on("click", () => callbacks.current.onDismiss());
    created.on("error", ({ error }) => {
      console.error(error);
      callbacks.current.onBaseMapChange("tiles-failed");
    });
    created.on("sourcedata", (event) => {
      // Only a tile that arrives proves the base map works: a source that failed also counts as loaded.
      if (event.sourceId === BASE_MAP_SOURCE && event.tile?.state === "loaded") callbacks.current.onBaseMapChange("ok");
    });
    updateView();
    setMap(created);
    return () => {
      setMap(undefined);
      setHasStyle(false);
      created.remove();
    };
  }, []);

  useLayerOnMap(hasStyle ? map : undefined, layer, showsLayer, layerView);

  const marksFor = useMemo(() => markIndex(incidents), [incidents]);
  const marks = useMemo(() => (view && showsMarks ? marksFor(view.bounds, view.zoom) : []), [marksFor, view, showsMarks]);
  const selectedKey = selected && placeKey(selected);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());

  // Finds which marks the visitor can see, for the tab order. After every render, since the detail, the credits
  // and the notices that may cover a mark all come and go with one, and so does the end of a move.
  useEffect(() => {
    if (!map) return;
    const covers = coversOf(map);
    const places = selected ? [...marks, { key: placeKey(selected), coordinates: selected.coordinates }] : marks;
    const next = new Set(places.filter(({ coordinates }) => isSeen(map, coordinates, covers)).map(({ key }) => key));
    setSeen((previous) => (previous.size === next.size && [...next].every((key) => previous.has(key)) ? previous : next));
  });

  // Tells the map which room the marks take, so that its names stay clear of them.
  useEffect(() => {
    if (!map || !hasStyle) return;
    const room = (coordinates: [number, number], size: number) =>
      ({ type: "Feature", geometry: { type: "Point", coordinates }, properties: { size } }) as const;
    const features = marks.filter((mark) => mark.key !== selectedKey).map((mark) => room(mark.coordinates, markSize(mark)));
    if (selected) features.push(room(selected.coordinates, SELECTED_SIZE));
    map.getSource<maplibregl.GeoJSONSource>(MARK_ROOM_SOURCE)?.setData({ type: "FeatureCollection", features });
  }, [map, hasStyle, marks, selected, selectedKey]);

  // Keeps the chosen Incident in the part of the map that its detail leaves free: when it is chosen, and when the
  // map changes size, as on turning a phone, unless the visitor had moved the map until it was out of sight.
  useEffect(() => {
    if (!map || !selected) return;
    const freeArea = () => {
      const area = map.getContainer().getBoundingClientRect();
      const cover = detail.current?.getBoundingClientRect();
      const isSheet = cover !== undefined && cover.width > area.width * 0.9;
      const width = cover && !isSheet ? cover.left - area.left : area.width;
      const height = cover && isSheet ? area.height - cover.height : area.height;
      return { width, height, offset: [(width - area.width) / 2, (height - area.height) / 2] as [number, number] };
    };
    const isClear = () => {
      const { width, height } = freeArea();
      const { x, y } = map.project(selected.coordinates);
      const margin = SELECTED_SIZE;
      return x > margin && x < width - margin && y > margin && y < height - margin && isSeen(map, selected.coordinates, coversOf(map));
    };
    const bringIn = () => {
      if (!isClear()) map.easeTo({ center: selected.coordinates, offset: freeArea().offset, duration: 400 });
    };
    let leftBehind = false;
    const onMove = (event: { originalEvent?: unknown }) => {
      // Only the visitor's own moves carry the event that caused them.
      if (event.originalEvent) leftBehind = !isSeen(map, selected.coordinates, coversOf(map), SELECTED_SIZE / 2);
    };
    const onResize = () => {
      if (!leftBehind) bringIn();
    };
    bringIn();
    map.on("move", onMove);
    map.on("resize", onResize);
    return () => {
      map.off("move", onMove);
      map.off("resize", onResize);
    };
    // Only when another Incident is chosen: a new copy of the same one is no reason to move the map.
  }, [map, selected?.id]);

  const zoomTo = (mark: ClusterMark) => {
    // The cluster is about to come apart: the focus goes to the map, which stays.
    map?.getCanvas().focus({ preventScroll: true });
    map?.easeTo({ center: mark.coordinates, zoom: Math.min(mark.expansionZoom, MAX_ZOOM), duration: 500 });
  };

  return (
    <>
      {/* MapLibre sets the position of its own container, so the size comes from a wrapper. Isolated, so that no
          mark rises over the detail, the notices or the credits. */}
      <div className="absolute inset-0 isolate">
        <div ref={container} className="size-full" data-testid="incident-map" />
      </div>
      {map &&
        marks
          .filter((mark) => mark.key !== selectedKey)
          .map((mark) =>
            mark.kind === "cluster" ? (
              <MapMark key={mark.key} map={map} coordinates={mark.coordinates} order={0} reachable={seen.has(mark.key)} label={`${clusterLabel(mark)} Acercar.`} onClick={() => zoomTo(mark)}>
                <ClusterTile count={mark.count} bands={mark.bands} />
              </MapMark>
            ) : (
              <MapMark
                key={mark.key}
                map={map}
                coordinates={mark.coordinates}
                order={1 + severityOf(mark.incidents[0]!.crimeType)}
                reachable={seen.has(mark.key)}
                label={placeLabel(mark.incidents)}
                place={mark.key}
                onClick={() => onSelect(mark.incidents[0]!)}
              >
                <PlaceTile type={mark.incidents[0]!.crimeType} count={mark.incidents.length} size={markSize(mark)} />
              </MapMark>
            ),
          )}
      {map && selected && (
        <MapMark
          key="selected"
          chosen
          map={map}
          coordinates={selected.coordinates}
          order={20}
          reachable={seen.has(placeKey(selected))}
          label={`Elegido: ${placeLabel([selected])}`}
          place={selectedKey}
          onClick={() => onSelect(selected)}
        >
          <PlaceTile type={selected.crimeType} count={samePlace(incidents, selected).length} size={SELECTED_SIZE} />
        </MapMark>
      )}
    </>
  );
}

type Box = { left: number; top: number; right: number; bottom: number };

/**
 * What lies over the map, in its pixels: whatever the page marks with `data-covers-map`, and the zoom buttons.
 * Measured by offsets, which leave out the movement the detail comes in with.
 */
function coversOf(map: maplibregl.Map): Box[] {
  const page = map.getContainer().closest("main")!;
  return [...page.querySelectorAll<HTMLElement>("[data-covers-map], .maplibregl-ctrl-group")].map((element) => {
    let [left, top] = [0, 0];
    for (let at: HTMLElement | null = element; at && at !== page; at = at.offsetParent as HTMLElement | null) {
      left += at.offsetLeft;
      top += at.offsetTop;
    }
    return { left, top, right: left + element.offsetWidth, bottom: top + element.offsetHeight };
  });
}

/** Whether a point of the map is in view, or less than `margin` pixels out of it, with nothing over it. */
function isSeen(map: maplibregl.Map, coordinates: [number, number], covers: Box[], margin = 0): boolean {
  const { x, y } = map.project(coordinates);
  const { clientWidth, clientHeight } = map.getContainer();
  if (x < -margin || y < -margin || x > clientWidth + margin || y > clientHeight + margin) return false;
  return !covers.some(({ left, top, right, bottom }) => x > left && x < right && y > top && y < bottom);
}

function markSize(mark: Mark): number {
  if (mark.kind === "cluster") return clusterLook(mark.count).size;
  return mark.incidents.length > 1 ? SHARED_SIZE : TILE_SIZE;
}

function placeLabel(incidents: ExportedIncident[]): string {
  const [incident] = incidents;
  if (incidents.length > 1) return `${countIncidents(incidents.length)} en ${placeText(incident!) || "este lugar"}. Ver detalle.`;
  return [CRIME_TYPES[incident!.crimeType].label, incident!.title, dateText(incident!)].join(". ");
}

function clusterLabel({ count, bands }: ClusterMark): string {
  const parts = SEVERITY_BANDS.map(({ id, label }, index) => `${bands[id]} de ${index === 0 ? "gravedad " : ""}${label}`);
  const without = count - bands.low - bands.mid - bands.high;
  if (without > 0) parts.push(`${without} sin gravedad asignada`);
  return `${countIncidents(count)}: ${parts.join(", ")}.`;
}

type MapMarkProps = {
  map: maplibregl.Map;
  coordinates: [number, number];
  /** Higher ones are drawn on top; the zoom buttons go over them all (`styles.css`). */
  order: number;
  /** Whether the visitor can see it, and so it is in the tab order: any other would take the focus unseen. */
  reachable: boolean;
  label: string;
  /** The exact point it stands for, so that focus can come back to it. */
  place?: string | undefined;
  /** The one whose detail is open: it grows from the size it had. */
  chosen?: boolean;
  onClick: () => void;
  children: ReactNode;
};

/** A React button held on the map by a MapLibre marker. */
function MapMark({ map, coordinates, order, reachable, label, place, chosen = false, onClick, children }: MapMarkProps) {
  const [element] = useState(() => document.createElement("div"));
  const [longitude, latitude] = coordinates;
  const marker = useRef<maplibregl.Marker>(null);

  useEffect(() => {
    const created = new maplibregl.Marker({ element }).setLngLat([longitude, latitude]).addTo(map);
    // The button inside is the control; the wrapper has nothing to announce.
    for (const attribute of ["aria-label", "role", "tabindex"]) element.removeAttribute(attribute);
    marker.current = created;
    return () => {
      created.remove();
    };
  }, [map, element]);

  useEffect(() => {
    marker.current?.setLngLat([longitude, latitude]);
  }, [longitude, latitude]);

  useEffect(() => {
    element.style.zIndex = String(order);
  }, [element, order]);

  // Its focus would go on where nobody sees it: the map takes it.
  useEffect(() => {
    if (!reachable && element.contains(document.activeElement)) map.getCanvas().focus({ preventScroll: true });
  }, [map, element, reachable]);

  // The same when it goes away, as on joining a cluster. In a layout effect, whose cleanup still finds the button
  // in place; and once the render is over, so that a detail that opens has already taken the focus.
  useLayoutEffect(
    () => () => {
      if (!element.contains(document.activeElement)) return;
      queueMicrotask(() => {
        if (document.activeElement === document.body) map.getCanvas().focus({ preventScroll: true });
      });
    },
    [map, element],
  );

  return createPortal(
    <button
      type="button"
      className={`mark grid min-h-7 min-w-7 place-items-center pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${chosen ? "mark-chosen" : ""}`}
      tabIndex={reachable ? 0 : -1}
      aria-label={label}
      data-place={place}
      onClick={(event) => {
        // The map closes the detail on a click of its own.
        event.stopPropagation();
        onClick();
      }}
    >
      <span className="mark-figure">{children}</span>
    </button>,
    element,
  );
}
