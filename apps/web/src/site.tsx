import { type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { App } from "./app.tsx";
import { focusOn } from "./focus.ts";
import { METHODOLOGY_PATH } from "./methodology-link.tsx";
import { MethodologyPage } from "./methodology-page.tsx";
import { LabBar, useLab } from "./prototype/lab.tsx";

const TITLES = { map: "Habitat Index: mapa de hechos de Gran Santa Fe", methodology: "Cómo se calcula el Índice de seguridad | Habitat Index" };

/** A static host may serve the page with a slash or its file's extension at the end. */
const pageAt = (pathname: string): keyof typeof TITLES => (pathname.replace(/(\.html|\/)$/, "") === METHODOLOGY_PATH ? "methodology" : "map");

/**
 * The two pages of the web, each with its own URL. Once the map has been opened it is never unmounted, only hidden
 * under the other page, so that coming back finds its position, its view, its filters and its panel as they were.
 */
export function Site({ urbanArea }: { urbanArea: string }) {
  // One for the two pages, so that trying again in either of them recovers both.
  // PROTOTYPE (#45): computed here instead of loaded.
  const { layer, lab } = useLab(urbanArea);
  const reloadLayer = () => location.reload();
  const [page, setPage] = useState(() => pageAt(location.pathname));
  const [hasOpenedMap, setHasOpenedMap] = useState(page === "map");
  if (page === "map" && !hasOpenedMap) setHasOpenedMap(true);
  /** The link that led to the methodology page: the focus goes back to it. */
  const opener = useRef<HTMLElement>(null);
  const shown = useRef(page);

  useEffect(() => {
    const onPopState = () => setPage(pageAt(location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useLayoutEffect(() => {
    document.title = TITLES[page];
    if (shown.current === page) return;
    shown.current = page;
    if (page === "map") {
      if (opener.current?.checkVisibility()) opener.current.focus({ preventScroll: true });
      else focusOn(["[data-opens-filters]"]);
      return;
    }
    // A modal sheet left open would keep the page under it from being used.
    for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) dialog.close();
    document.querySelector<HTMLElement>("[data-reading-page] h1")?.focus({ preventScroll: true });
  }, [page]);

  /** Follows the links between the two pages without loading the web again. */
  const onClick = (event: MouseEvent) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[href^='/']");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (page === "map") opener.current = link;
    history.pushState(null, "", link.href);
    setPage(pageAt(location.pathname));
    scrollTo(0, 0);
  };

  return (
    <div onClick={onClick}>
      {hasOpenedMap && (
        // Out of sight and of the tab order, but with its size, so that the map does not move.
        <div className={page === "map" ? undefined : "invisible fixed inset-0"}>
          <App urbanArea={urbanArea} layer={layer} onReloadLayer={reloadLayer} />
        </div>
      )}
      {import.meta.env.DEV && page === "map" && <LabBar {...lab} />}
      {page === "methodology" && <MethodologyPage urbanArea={urbanArea} layer={layer} onReloadLayer={reloadLayer} />}
    </div>
  );
}
