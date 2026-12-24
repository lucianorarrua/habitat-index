import type { SecurityLayerExport } from "@habitat/shared";
import { BlockToggle } from "./block-toggle.tsx";
import { LayerLegend } from "./layer-legend.tsx";
import type { Load } from "./use-export.ts";

type Props = {
  layer: Load<SecurityLayerExport>;
  isOn: boolean;
  onToggle: (isOn: boolean) => void;
  /** What the visitor reads when the Layer cannot be loaded. */
  failure: string;
  onRetry: () => void;
};

/** The first block of the panel: puts the security Layer on the map and explains it. */
export const LayerBlock = ({ layer, isOn, onToggle, failure, onRetry }: Props) => (
  <section aria-label="Índice de seguridad" data-layer-block>
    <BlockToggle label="Índice de seguridad" checked={isOn} onChange={onToggle} />
    {isOn && (
      <div className="mt-1">
        <p className="text-label text-shell-muted" role="status">
          {layer.status === "loading" && "Cargando el índice…"}
          {layer.status === "failed" && failure}
        </p>
        {layer.status === "failed" && (
          <button type="button" className="mt-2 h-11 rounded-control bg-surface px-4 font-semibold text-shell" onClick={onRetry}>
            Reintentar
          </button>
        )}
        {layer.status === "ready" && <LayerLegend parameters={layer.data.parameters} />}
      </div>
    )}
  </section>
);
