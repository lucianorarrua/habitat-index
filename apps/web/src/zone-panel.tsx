import { bandCount, type SecurityLayerExport, type SecurityZone } from "@habitat/shared";
import { type Ref, useEffect, useId, useRef } from "react";
import { bandColor, bandPhrase, bandTextColor } from "./bands.ts";
import { FloatingCard } from "./floating-card.tsx";
import { countCells, formatDecimal } from "./text.ts";
import { WeightedSum } from "./weighted-sum.tsx";
import { zoneSummary } from "./zones.ts";

type Props = {
  ref: Ref<HTMLElement>;
  zone: SecurityZone;
  layer: SecurityLayerExport;
  /** Opens the panel of the Cell that was tapped, which names its Incidents. */
  onOpenCell: () => void;
  onClose: () => void;
};

/** What a Zone (Zona) joins, and why it has its colour. */
export function ZonePanel({ ref, zone, layer, onOpenCell, onClose }: Props) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const bands = bandCount(layer.parameters.bandScale);
  const { km2, lowest, highest } = zoneSummary(layer, zone);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  return (
    <FloatingCard
      ref={ref}
      titleId={titleId}
      tone="bg-joint text-ink"
      toneStyle={{ backgroundColor: bandColor(zone.band, bands), color: bandTextColor(zone.band, bands) }}
      closeLabel="Cerrar el panel"
      onClose={onClose}
      header={
        <p className="flex-1 tabular-nums">
          <span className="block font-semibold">
            Zona de Franja {zone.band} de {bands}
          </span>
          {countCells(zone.cells.length)}, {formatDecimal(km2)} km²
        </p>
      }
    >
      <h2 ref={title} id={titleId} tabIndex={-1} className="mb-3 text-title font-semibold text-balance outline-none">
        {bandPhrase(zone.band, bands)}
      </h2>
      <p className="mb-4">Una zona junta hexágonos vecinos de la misma franja. No es un barrio ni un límite oficial.</p>
      <WeightedSum layer={layer} lowest={lowest} highest={highest}>
        {zone.cells.length > 1 && (
          <p className="mt-2">Es la de sus hexágonos, de la más baja a la más alta. No se suman entre sí, porque un mismo hecho cuenta en varios.</p>
        )}
      </WeightedSum>
      <button type="button" className="mt-5 min-h-11 w-full rounded-control bg-shell px-4 font-semibold text-surface hover:bg-shell-deep" onClick={onOpenCell}>
        Ver los hechos de este punto
      </button>
    </FloatingCard>
  );
}
