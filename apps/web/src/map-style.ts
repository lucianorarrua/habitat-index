import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";
import { GROUND, INK, SURFACE } from "./ground.ts";

/**
 * The base map of DESIGN.md: water, parks, streets and names, muted so they never compete with the Incidents.
 * No shops, buildings or relief. The tiles are OpenFreeMap's, in the unmodified OpenMapTiles schema, so any other
 * provider of that schema can replace them by changing `url` and `glyphs`.
 */
const WATER = "#b9ccd0";
const PARK = "#d3dccf";
const STREET = "#fbfcfa";
const STREET_MINOR = "#f1f3ef";
const LABEL = "#5b6863";
const LABEL_WATER = "#4a6268";

const NAME: ExpressionSpecification = ["coalesce", ["get", "name:es"], ["get", "name"]];
const classIn = (...classes: string[]): ExpressionSpecification => ["in", ["get", "class"], ["literal", classes]];
const widthByZoom = (...stops: number[]): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.5], ["zoom"], ...stops] as unknown as ExpressionSpecification;

/** How the names of streets, neighborhoods and towns are written on the ground. */
export const NAME_PAINT = { "text-color": LABEL, "text-halo-color": GROUND, "text-halo-width": 1.4 };
/** The same names with the Layer on: they would be lost on its darkest Bands. */
export const NAME_PAINT_OVER_CELLS = { "text-color": INK, "text-halo-color": SURFACE, "text-halo-width": 1.7 };
export const NAME_LAYERS = ["street-minor-name", "street-major-name", "neighborhood-name", "town-name"];

/** The Cells go right under it: they cover the parks, and the water and the streets stay on top. */
export const FIRST_LAYER_OVER_CELLS = "water";
/** The first of the names: what goes before it is over the streets and under every name. */
export const FIRST_NAME_LAYER = "water-name";

export const BASE_MAP_SOURCE = "openmaptiles";

/** Where the map learns the room each mark takes: points with their `size` in pixels. */
export const MARK_ROOM_SOURCE = "mark-room";
export const MARK_ROOM_IMAGE = "mark-room";
export const MARK_ROOM_IMAGE_SIZE = 10;

/** A name moves to a side of its point when a mark is on it. */
const asideOfMarks = {
  "text-variable-anchor": ["center", "top", "bottom", "left", "right"] as ("center" | "top" | "bottom" | "left" | "right")[],
  "text-radial-offset": 1.4,
  "text-justify": "auto" as const,
};

export const MAP_STYLE: StyleSpecification = {
  version: 8,
  // The Layer goes on and off at once, the names that change with it included.
  transition: { duration: 0, delay: 0 },
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    [MARK_ROOM_SOURCE]: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
    [BASE_MAP_SOURCE]: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
  },
  layers: [
    { id: "ground", type: "background", paint: { "background-color": GROUND } },
    { id: "wood", type: "fill", source: BASE_MAP_SOURCE, "source-layer": "landcover", filter: classIn("wood"), paint: { "fill-color": PARK, "fill-opacity": 0.5 } },
    { id: "park", type: "fill", source: BASE_MAP_SOURCE, "source-layer": "park", paint: { "fill-color": PARK } },
    { id: "green", type: "fill", source: BASE_MAP_SOURCE, "source-layer": "landcover", filter: ["==", ["get", "subclass"], "park"], paint: { "fill-color": PARK } },
    { id: "water", type: "fill", source: BASE_MAP_SOURCE, "source-layer": "water", paint: { "fill-color": WATER } },
    { id: "waterway", type: "line", source: BASE_MAP_SOURCE, "source-layer": "waterway", paint: { "line-color": WATER, "line-width": widthByZoom(10, 0.6, 16, 4) } },
    {
      id: "street-minor", type: "line", source: BASE_MAP_SOURCE, "source-layer": "transportation", minzoom: 12,
      filter: classIn("minor", "service", "track"),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": STREET_MINOR, "line-width": widthByZoom(12, 0.5, 14, 1.6, 18, 14) },
    },
    {
      id: "street-major", type: "line", source: BASE_MAP_SOURCE, "source-layer": "transportation",
      filter: classIn("secondary", "tertiary"),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": STREET, "line-width": widthByZoom(9, 0.5, 13, 2.2, 18, 20) },
    },
    {
      id: "road", type: "line", source: BASE_MAP_SOURCE, "source-layer": "transportation",
      filter: classIn("motorway", "trunk", "primary"),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": STREET, "line-width": widthByZoom(8, 1, 13, 3.6, 18, 26) },
    },
    {
      id: "water-name", type: "symbol", source: BASE_MAP_SOURCE, "source-layer": "water_name", filter: ["==", ["geometry-type"], "Point"],
      layout: { "text-field": NAME, "text-font": ["Noto Sans Italic"], "text-size": 12, "text-max-width": 7 },
      paint: { "text-color": LABEL_WATER },
    },
    {
      id: "waterway-name", type: "symbol", source: BASE_MAP_SOURCE, "source-layer": "waterway", minzoom: 12,
      layout: { "symbol-placement": "line", "text-field": NAME, "text-font": ["Noto Sans Italic"], "text-size": 12 },
      paint: { "text-color": LABEL_WATER, "text-halo-color": WATER, "text-halo-width": 1 },
    },
    {
      id: "street-minor-name", type: "symbol", source: BASE_MAP_SOURCE, "source-layer": "transportation_name", minzoom: 15,
      filter: classIn("minor", "service"),
      layout: { "symbol-placement": "line", "text-field": NAME, "text-font": ["Noto Sans Regular"], "text-size": 12 },
      paint: NAME_PAINT,
    },
    {
      id: "street-major-name", type: "symbol", source: BASE_MAP_SOURCE, "source-layer": "transportation_name", minzoom: 13,
      filter: classIn("primary", "secondary", "tertiary", "trunk"),
      layout: { "symbol-placement": "line", "text-field": NAME, "text-font": ["Noto Sans Regular"], "text-size": 12 },
      paint: NAME_PAINT,
    },
    {
      id: "neighborhood-name", type: "symbol", source: BASE_MAP_SOURCE, "source-layer": "place", minzoom: 11, maxzoom: 17,
      filter: classIn("suburb", "quarter", "neighbourhood", "hamlet"),
      layout: { "text-field": NAME, "text-font": ["Noto Sans Regular"], "text-size": 13, "text-max-width": 8, "text-padding": 6, ...asideOfMarks },
      paint: NAME_PAINT,
    },
    {
      id: "town-name", type: "symbol", source: BASE_MAP_SOURCE, "source-layer": "place", maxzoom: 14,
      filter: classIn("city", "town", "village"),
      layout: {
        "text-field": NAME, "text-font": ["Noto Sans Bold"], "text-max-width": 8, ...asideOfMarks,
        "text-size": ["match", ["get", "class"], "city", 19, "town", 16, 13],
      },
      paint: NAME_PAINT,
    },
    // The marks are HTML over the map, which does not know them. This invisible layer, placed first because it
    // is the last one, takes their room so that no name ends up under a mark.
    {
      id: "mark-room", type: "symbol", source: MARK_ROOM_SOURCE,
      layout: {
        "icon-image": MARK_ROOM_IMAGE, "icon-size": ["/", ["get", "size"], MARK_ROOM_IMAGE_SIZE],
        "icon-allow-overlap": true, "icon-padding": 1,
      },
      paint: { "icon-opacity": 0 },
    },
  ],
};
