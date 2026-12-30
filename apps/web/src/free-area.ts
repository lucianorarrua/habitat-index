import type * as maplibregl from "maplibre-gl";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * What lies over the map, in its pixels: whatever the page marks with `data-covers-map`, and the zoom buttons.
 * Measured by offsets, which leave out the movement the detail comes in with.
 */
export function coversOf(map: maplibregl.Map): Box[] {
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
export function isSeen(map: maplibregl.Map, coordinates: [number, number], covers: Box[], margin = 0): boolean {
  const { x, y } = map.project(coordinates);
  const { clientWidth, clientHeight } = map.getContainer();
  if (x < -margin || y < -margin || x > clientWidth + margin || y > clientHeight + margin) return false;
  return !covers.some(({ left, top, right, bottom }) => x > left && x < right && y > top && y < bottom);
}

/** The part of the map that the open card leaves free, from its top left corner, in pixels. */
export function freeAreaOf(map: maplibregl.Map, card: HTMLElement | null): { width: number; height: number } {
  const area = map.getContainer().getBoundingClientRect();
  const cover = card?.getBoundingClientRect();
  const isSheet = cover !== undefined && cover.width > area.width * 0.9;
  return {
    width: cover && !isSheet ? cover.left - area.left : area.width,
    height: cover && isSheet ? area.height - cover.height : area.height,
  };
}

/** What the visitor chose on the map: a point, or a shape with its corners. */
export type Chosen = { key: string; center: [number, number]; corners?: [number, number][] };

type Point = { x: number; y: number };

/** Whether a line from the point to the right crosses the shape's sides an odd number of times. */
const isInside = (shape: Point[], { x, y }: Point): boolean =>
  shape.filter((a, i) => {
    const b = shape.at(i - 1)!;
    return a.y > y !== b.y > y && x < a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y);
  }).length %
    2 ===
  1;

/** The size of the mark of the chosen Incident, which is also the room kept around it. */
export const SELECTED_SIZE = 46;
/** The room kept around a chosen shape, for its border. */
const BORDER_ROOM = 8;

/** Where the map is in the window, and the size of that. */
export type Room = { top: number; height: number; windowWidth: number; windowHeight: number };

/**
 * How far down the page has moved what is on the map, in pixels, by giving it another room: the map keeps its centre in
 * the middle of it. Nothing when it is the window that changed.
 */
export function shiftByPage(before: Room, after: Room): number | undefined {
  if (before.windowWidth !== after.windowWidth || before.windowHeight !== after.windowHeight) return undefined;
  return after.top - before.top + (after.height - before.height) / 2;
}

function roomOf(map: maplibregl.Map): Room {
  const { top, height } = map.getContainer().getBoundingClientRect();
  return { top, height, windowWidth: innerWidth, windowHeight: innerHeight };
}

/**
 * Keeps every place where it was on the screen when another Layer (Capa) takes the map more or less room, as on a phone,
 * where the credits of each one take their own lines. Until the visitor changes the Layer, the credits that arrive only
 * make the first view smaller. Returns whether the last change of size was one of these, which `useKeptInView` leaves alone.
 */
export function useStillOnLayerChange(map: maplibregl.Map | undefined, layerName: string): RefObject<boolean> {
  const firstLayer = useRef(layerName);
  const hasChanged = useRef(false);
  const isStill = useRef(false);
  useLayoutEffect(() => {
    if (layerName !== firstLayer.current) hasChanged.current = true;
  }, [layerName]);
  useEffect(() => {
    if (!map) return;
    let room = roomOf(map);
    const onResize = () => {
      const next = roomOf(map);
      const shift = hasChanged.current ? shiftByPage(room, next) : undefined;
      room = next;
      isStill.current = shift !== undefined;
      if (shift) map.panBy([0, shift], { duration: 0 });
    };
    map.on("resize", onResize);
    return () => {
      map.off("resize", onResize);
    };
  }, [map]);
  return isStill;
}

/**
 * Keeps what was chosen in the part of the map that its card leaves free: when it is chosen, and when the map changes
 * size, as on turning a phone, unless the visitor had moved the map until it was out of sight, or it was a change of
 * Layer that took its room (`isStill`).
 */
export function useKeptInView(map: maplibregl.Map | undefined, chosen: Chosen | undefined, opening: number, card: RefObject<HTMLElement | null>, isStill: RefObject<boolean>) {
  const broughtIn = useRef<number>(undefined);
  useEffect(() => {
    if (!map || !chosen) return;
    const { center, corners } = chosen;
    const boxOf = (): Box => {
      const points = (corners ?? [center]).map((point) => map.project(point));
      const room = corners ? BORDER_ROOM : SELECTED_SIZE;
      const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
      return { left: Math.min(...xs) - room, top: Math.min(...ys) - room, right: Math.max(...xs) + room, bottom: Math.max(...ys) + room };
    };
    const isClear = () => {
      const { width, height } = freeAreaOf(map, card.current);
      const { left, top, right, bottom } = boxOf();
      // A shape seen from so close that it does not fit is clear while it fills the middle: the zoom is the visitor's.
      if (corners && (right - left > width || bottom - top > height)) return isInside(corners.map((corner) => map.project(corner)), { x: width / 2, y: height / 2 });
      return left > 0 && right < width && top > 0 && bottom < height && isSeen(map, center, coversOf(map));
    };
    const isInSight = () => {
      if (!corners) return isSeen(map, center, coversOf(map), SELECTED_SIZE / 2);
      const { width, height } = freeAreaOf(map, card.current);
      const { left, top, right, bottom } = boxOf();
      return left < width && right > 0 && top < height && bottom > 0;
    };
    const bringIn = () => {
      if (isClear()) return;
      const { width, height } = freeAreaOf(map, card.current);
      const { clientWidth, clientHeight } = map.getContainer();
      map.easeTo({ center, offset: [(width - clientWidth) / 2, (height - clientHeight) / 2], duration: 400 });
    };
    let leftBehind = false;
    const onMove = (event: { originalEvent?: unknown }) => {
      // Only the visitor's own moves carry the event that caused them.
      if (event.originalEvent) leftBehind = !isInSight();
    };
    const onResize = () => {
      if (!leftBehind && !isStill.current) bringIn();
    };
    // What another control chose in place of what was open, as on changing the Layer, does not move the map.
    if (broughtIn.current !== opening) bringIn();
    broughtIn.current = opening;
    map.on("move", onMove);
    map.on("resize", onResize);
    return () => {
      map.off("move", onMove);
      map.off("resize", onResize);
    };
    // Only when something else is chosen: a new copy of the same is no reason to move the map.
  }, [map, chosen?.key]);
}
