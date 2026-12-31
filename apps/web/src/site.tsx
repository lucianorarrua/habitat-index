import { type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { App } from "./app.tsx";
import { focusOn } from "./focus.ts";
import { HasParts, methodologyPath } from "./methodology-link.tsx";
import { MethodologyPage } from "./methodology-page.tsx";
import { loadSecurityLayer } from "./security-layer.ts";
import { useExport } from "./use-export.ts";
import { useHousingCostLayer } from "./use-housing-cost-layer.ts";

const TITLES = {
  map: "Habitat Index: mapa de hechos de Gran Santa Fe",
  /** The page explains one index or, with the housing cost Layer, all of them. */
  methodology: { one: "Cómo se calcula el Índice de seguridad | Habitat Index", all: "Metodología | Habitat Index" },
};

/** A static host may serve the page with a slash or its file's extension at the end. */
const pageAt = (pathname: string): keyof typeof TITLES => (pathname.replace(/(\.html|\/)$/, "") === methodologyPath() ? "methodology" : "map");

/**
 * The two pages of the web, each with its own URL. Once the map has been opened it is never unmounted, only hidden
 * under the other page, so that coming back finds its position, its view, its filters and its panel as they were.
 */
export function Site({ urbanArea }: { urbanArea: string }) {
  // One of each for the two pages, so that trying again in either of them recovers both.
  const [layer, reloadLayer] = useExport(loadSecurityLayer, urbanArea);
  const [housing, reloadHousing] = useHousingCostLayer(urbanArea);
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

  const hasHousing = housing !== undefined;
  useLayoutEffect(() => {
    document.title = page === "map" ? TITLES.map : TITLES.methodology[hasHousing ? "all" : "one"];
  }, [page, hasHousing]);

  useLayoutEffect(() => {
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
    <HasParts value={hasHousing}>
      <div onClick={onClick}>
        {hasOpenedMap && (
          // Out of sight and of the tab order, but with its size, so that the map does not move.
          <div className={page === "map" ? undefined : "invisible fixed inset-0"}>
            <App urbanArea={urbanArea} layer={layer} onReloadLayer={reloadLayer} housing={housing} onReloadHousing={reloadHousing} />
          </div>
        )}
        {page === "methodology" && <MethodologyPage urbanArea={urbanArea} layer={layer} onReloadLayer={reloadLayer} housing={housing} onReloadHousing={reloadHousing} />}
      </div>
    </HasParts>
  );
}
