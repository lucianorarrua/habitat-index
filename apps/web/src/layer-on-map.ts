import type * as maplibregl from "maplibre-gl";
import { useEffect, useMemo } from "react";
import type { BandLook } from "./bands.ts";
import { GROUND, HATCH, HATCH_CROSSED, INK } from "./ground.ts";
import { cellFeatures, type GroundLayer, type LayerView, separatorZoom, zoneFeatures } from "./ground-layer.ts";
import { FIRST_LAYER_OVER_CELLS, FIRST_NAME_LAYER, NAME_LAYERS, NAME_PAINT, NAME_PAINT_OVER_CELLS } from "./map-style.ts";

const CELLS_SOURCE = "layer-cells";
const HATCH_IMAGE = "cell-hatch";
const CROSSED_IMAGE = "cell-hatch-crossed";
const SEPARATORS = "cell-separators";
const ZONES_SOURCE = "layer-zones";
const ZONE_OUTLINES = "zone-outlines";
/** What draws the Layer in each view, from bottom to top: only the lines change. */
const VIEW_LAYERS: Record<LayerView, string[]> = {
  cells: ["cell-hatch", "cell-bands", SEPARATORS],
  zones: ["cell-hatch", "cell-bands", ZONE_OUTLINES],
};
const LAYERS = new Set(Object.values(VIEW_LAYERS).flat());

/**
 * Draws a Layer (Capa) on the base map, over the parks and under the water, the streets and the names,
 * which turn darker to be read on it. `map` is given once its style is there.
 */
export function useLayerOnMap(map: maplibregl.Map | undefined, layer: GroundLayer | undefined, look: BandLook, isOn: boolean, view: LayerView) {
  const shapes = useMemo(() => layer && { cells: cellFeatures(layer, look), zones: zoneFeatures(layer) }, [layer, look]);

  useEffect(() => {
    if (map) addCellLayers(map);
  }, [map]);

  useEffect(() => {
    if (!map || !layer || !shapes) return;
    map.getSource<maplibregl.GeoJSONSource>(CELLS_SOURCE)?.setData(shapes.cells);
    map.getSource<maplibregl.GeoJSONSource>(ZONES_SOURCE)?.setData(shapes.zones);
    map.setLayerZoomRange(SEPARATORS, separatorZoom(layer), 24);
  }, [map, layer, shapes]);

  const isDrawn = isOn && layer !== undefined;
  useEffect(() => {
    if (!map) return;
    for (const id of LAYERS) map.setLayoutProperty(id, "visibility", isDrawn && VIEW_LAYERS[view].includes(id) ? "visible" : "none");
  }, [map, isDrawn, view]);

  useEffect(() => {
    if (!map) return;
    const paint = isDrawn ? NAME_PAINT_OVER_CELLS : NAME_PAINT;
    for (const id of NAME_LAYERS) {
      map.setPaintProperty(id, "text-color", paint["text-color"]);
      map.setPaintProperty(id, "text-halo-color", paint["text-halo-color"]);
      map.setPaintProperty(id, "text-halo-width", paint["text-halo-width"]);
    }
  }, [map, isDrawn]);
}

function addCellLayers(map: maplibregl.Map) {
  map.addImage(HATCH_IMAGE, hatchImage(HATCH, 1.5), { pixelRatio: 2 });
  map.addImage(CROSSED_IMAGE, hatchImage(HATCH_CROSSED, 2.2, true), { pixelRatio: 2 });
  // Without simplifying: neighbours that lose different corners would leave gaps between them.
  map.addSource(CELLS_SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] }, tolerance: 0 });
  const isBanded: maplibregl.FilterSpecification = ["==", ["get", "status"], "banded"];
  const source = CELLS_SOURCE;
  map.addLayer(
    {
      id: "cell-hatch",
      type: "fill",
      source,
      filter: ["==", ["get", "status"], "insufficient_data"],
      paint: { "fill-pattern": ["match", ["get", "hatch"], "crossed", CROSSED_IMAGE, HATCH_IMAGE] },
    },
    FIRST_LAYER_OVER_CELLS,
  );
  map.addLayer({ id: "cell-bands", type: "fill", source, filter: isBanded, paint: { "fill-color": ["get", "color"] } }, FIRST_LAYER_OVER_CELLS);
  map.addLayer({ id: SEPARATORS, type: "line", source, filter: isBanded, paint: { "line-color": GROUND, "line-width": 1 } }, FIRST_LAYER_OVER_CELLS);
  map.addSource(ZONES_SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] }, tolerance: 0 });
  map.addLayer(
    { id: ZONE_OUTLINES, type: "line", source: ZONES_SOURCE, layout: { "line-join": "round" }, paint: { "line-color": INK, "line-width": 1.5 } },
    // Over the streets, which would cut it into dashes.
    FIRST_NAME_LAYER,
  );
}

/**
 * A tile of diagonals over the ground, crossed by others when `isCrossed`, at two pixels per CSS pixel; the lines meet
 * at its edges. MapLibre draws a pattern at up to twice its size between one zoom level and the next, so the plain one
 * starts a little finer than the line of 1px it stands for.
 */
function hatchImage(color: string, lineWidth: number, isCrossed = false): { width: number; height: number; data: Uint8Array } {
  const side = 12;
  const [ground, line] = [GROUND, color].map(channels) as [number[], number[]];
  const data = new Uint8Array(side * side * 4);
  const inkAt = (steps: number) => Math.min(1, Math.max(0, lineWidth / 2 + 0.5 - Math.min(steps, side - steps) / Math.SQRT2));
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const ink = Math.max(inkAt((x + y + 1) % side), isCrossed ? inkAt((x - y + side) % side) : 0);
      data.set([0, 1, 2].map((i) => Math.round(ground[i]! + (line[i]! - ground[i]!) * ink)).concat(255), (y * side + x) * 4);
    }
  }
  return { width: side, height: side, data };
}

/** Red, green and blue of a `#rrggbb` colour. */
const channels = (color: string): number[] => [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
