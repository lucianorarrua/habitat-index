import { bandCount, type ExportedIncident, type SecurityCell, type SecurityLayerExport } from "@habitat/shared";
import { type Ref, useEffect, useId, useRef } from "react";
import { bandColor, bandPhrase, bandTextColor } from "./bands.ts";
import { FloatingCard } from "./floating-card.tsx";

type Props = {
  ref: Ref<HTMLElement>;
  cell: SecurityCell;
  layer: SecurityLayerExport;
  /** The Incident whose detail the visitor comes back from: the focus goes to it, not to the title. */
  returningTo: string | undefined;
  onSelect: (incident: ExportedIncident) => void;
  onClose: () => void;
};

/** Why a Cell has its colour, or why it has none. */
export function CellPanel({ ref, cell, layer, onClose }: Props) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const bands = bandCount(layer.parameters.bandScale);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  return (
    <FloatingCard
      ref={ref}
      titleId={titleId}
      tone="bg-joint text-ink"
      toneStyle={cell.band === null ? undefined : { backgroundColor: bandColor(cell.band, bands), color: bandTextColor(cell.band, bands) }}
      closeLabel="Cerrar el panel"
      onClose={onClose}
      header={<p className="flex-1 font-semibold">{cell.band === null ? "Sin franja" : `Franja ${cell.band} de ${bands}`}</p>}
    >
      <h2 ref={title} id={titleId} tabIndex={-1} className="mb-3 text-title font-semibold text-balance outline-none">
        {cell.band === null ? "Sin franja" : bandPhrase(cell.band, bands)}
      </h2>
    </FloatingCard>
  );
}
