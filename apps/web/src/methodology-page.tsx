import type { SecurityLayerExport } from "@habitat/shared";
import { useRef } from "react";
import { MethodologyArticle } from "./methodology-article.tsx";
import { publicPath } from "./public-path.ts";
import { loadUrbanArea } from "./urban-area.ts";
import { type Load, useExport } from "./use-export.ts";

type Props = { urbanArea: string; layer: Load<SecurityLayerExport>; onReloadLayer: () => void };

/** The public page that explains the security index, to be read rather than operated (DESIGN.md, "Página de metodología"). */
export function MethodologyPage({ urbanArea, layer, onReloadLayer }: Props) {
  const [area, reloadArea] = useExport(loadUrbanArea, urbanArea);
  const main = useRef<HTMLElement>(null);

  const retry = () => {
    onReloadLayer();
    if (area.status === "failed") reloadArea();
    // The button goes away when pressed.
    main.current?.querySelector("h1")?.focus({ preventScroll: true });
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
        <MethodologyArticle layer={layer} area={area} onRetry={retry} />
      </main>
    </div>
  );
}
