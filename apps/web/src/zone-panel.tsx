import { bandCount, type SecurityLayerExport, type SecurityZone } from "@habitat/shared";
import { type Ref, useEffect, useId, useRef } from "react";
import { bandColor, bandPhrase, bandTextColor, isDarkBand } from "./bands.ts";
import { WeightedSum } from "./figure.tsx";
import { FloatingCard } from "./floating-card.tsx";
import { MethodologyLink } from "./methodology-link.tsx";
import { countCells, formatArea, sumRangeText } from "./text.ts";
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
      tone={isDarkBand(zone.band, bands) ? "on-dark" : ""}
      toneStyle={{ backgroundColor: bandColor(zone.band, bands), color: bandTextColor(zone.band, bands) }}
      closeLabel="Cerrar el panel"
      onClose={onClose}
      header={
        <p className="flex-1 tabular-nums">
          <span className="block font-semibold">
            Zona de Franja {zone.band} de {bands}
          </span>
          {countCells(zone.cells.length)}, {formatArea(km2)}
        </p>
      }
    >
      <h2 ref={title} id={titleId} tabIndex={-1} className="mb-3 text-title font-semibold text-balance outline-none">
        {bandPhrase(zone.band, bands)}
      </h2>
      <p className="mb-4">Una zona junta hexágonos vecinos de la misma franja. No es un barrio ni un límite oficial.</p>
      <dl>
        <WeightedSum layer={layer} value={sumRangeText(lowest, highest)}>
          {zone.cells.length > 1 && "La zona va del hexágono con la suma más baja al de la más alta. No se suman entre sí: un mismo hecho cuenta en varios."}
        </WeightedSum>
      </dl>
      <button type="button" className="mt-5 min-h-11 w-full rounded-control bg-shell px-4 font-semibold text-surface hover:bg-shell-deep" onClick={onOpenCell}>
        Ver los hechos de este punto
      </button>
      <p className="mt-4">
        <MethodologyLink>Cómo se calcula el índice</MethodologyLink>
      </p>
    </FloatingCard>
  );
}
