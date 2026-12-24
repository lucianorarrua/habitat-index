/** Puts the focus on the first of these that can be seen or, with none, on the map. */
export function focusOn(selectors: string[]) {
  const back = [...selectors, ".maplibregl-canvas"].flatMap((selector) => [...document.querySelectorAll<HTMLElement>(selector)]).find((element) => element.checkVisibility());
  back?.focus({ preventScroll: true });
}
