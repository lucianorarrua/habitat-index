import type { HousingCostLayerExport, SecurityLayerExport } from "@habitat/shared";
import { useRef } from "react";
import { MethodologyArticle } from "./methodology-article.tsx";
import { HABITABILITY_PART, HOUSING_PART } from "./methodology-link.tsx";
import { publicPath } from "./public-path.ts";
import { loadUrbanArea } from "./urban-area.ts";
import { type Load, useExport } from "./use-export.ts";

type Props = { urbanArea: string; layer: Load<SecurityLayerExport>; onReloadLayer: () => void; housing: Load<HousingCostLayerExport> | undefined; onReloadHousing: () => void };

/** The public page that explains the indexes, to be read rather than operated (DESIGN.md, "Página de metodología"). */
export function MethodologyPage({ urbanArea, layer, onReloadLayer, housing, onReloadHousing }: Props) {
  const [area, reloadArea] = useExport(loadUrbanArea, urbanArea);
  const main = useRef<HTMLElement>(null);

  // The button goes away when pressed, so the focus moves to the title of what it was about, and the view stays.
  const focusTitle = (heading: string) => main.current?.querySelector<HTMLElement>(heading)?.focus({ preventScroll: true });
  const retry = () => {
    onReloadLayer();
    if (area.status === "failed") reloadArea();
    focusTitle("h1");
  };
  const retryHousing = () => {
    onReloadHousing();
    focusTitle(`#${HOUSING_PART}`);
  };
  const retryBoth = () => {
    if (layer.status === "failed") onReloadLayer();
    if (housing?.status === "failed") onReloadHousing();
    focusTitle(`#${HABITABILITY_PART}`);
  };

  return (
    <div data-reading-page className="min-h-dvh bg-surface">
      <header className="on-dark sticky top-0 z-10 flex items-center justify-between gap-3 bg-shell py-2 pr-2 pl-4 text-surface desktop:px-6">
        <p className="text-[1.25rem] leading-tight font-bold">Habitat Index</p>
        <a href={publicPath()} className="flex h-11 items-center rounded-control bg-surface px-4 font-semibold text-shell">
          Volver al mapa
        </a>
      </header>
      <main ref={main} className="mx-auto max-w-[calc(68ch+2rem)] px-4 pt-6 pb-16">
        <MethodologyArticle layer={layer} area={area} onRetry={retry} housing={housing} onRetryHousing={retryHousing} onRetryBoth={retryBoth} />
      </main>
    </div>
  );
}
