import { cellToBoundary, cellToLatLng } from "h3-js";
import type * as maplibregl from "maplibre-gl";
import { useEffect } from "react";
import { INK } from "./ground.ts";
import { FIRST_NAME_LAYER } from "./map-style.ts";
import type { Chosen } from "./free-area.ts";

type Position = [number, number];
/** The shape of what is chosen: a Cell's, or that of a group of them, which may have holes. */
export type Outline = { type: "Polygon"; coordinates: Position[][] } | { type: "MultiPolygon"; coordinates: Position[][][] };

export const cellOutline = (h3: string): Outline => ({ type: "Polygon", coordinates: [cellToBoundary(h3, true) as Position[]] });

/** A Cell as something to keep in view. `opening` is that of its card: another one may cover it even if the Cell is the same. */
export function chosenCell(h3: string, opening: number): Chosen {
  const [latitude, longitude] = cellToLatLng(h3);
  return { key: `${h3} ${opening}`, center: [longitude, latitude], corners: cellToBoundary(h3, true) as Position[] };
}

const SOURCE = "chosen-outline";
const INK_WIDTH = 3.5;
const LIGHT_WIDTH = 2;

/** Marks on the map what is chosen, with a border of ink and a light one around it. `map` is given once its style is there. */
export function useChosenOnMap(map: maplibregl.Map | undefined, outline: Outline | undefined) {
  useEffect(() => {
    if (!map) return;
    map.addSource(SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] }, tolerance: 0 });
    const layout = { "line-join": "round" } as const;
    map.addLayer(
      {
        id: "chosen-outline-light", type: "line", source: SOURCE, layout,
        // To the outside: the light one never eats into the colour.
        paint: { "line-color": "#f8f9f7", "line-width": LIGHT_WIDTH, "line-offset": -(INK_WIDTH + LIGHT_WIDTH) / 2 },
      },
      FIRST_NAME_LAYER,
    );
    map.addLayer({ id: "chosen-outline", type: "line", source: SOURCE, layout, paint: { "line-color": INK, "line-width": INK_WIDTH } }, FIRST_NAME_LAYER);
  }, [map]);

  useEffect(() => {
    map?.getSource<maplibregl.GeoJSONSource>(SOURCE)?.setData({
      type: "FeatureCollection",
      features: outline ? [{ type: "Feature", geometry: outline, properties: {} }] : [],
    });
  }, [map, outline]);
}
