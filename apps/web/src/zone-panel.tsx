import { bandCount, type SecurityLayerExport, type SecurityZone } from "@habitat/shared";
import { type Ref, useId } from "react";
import { bandPhrase, bandTone } from "./bands.ts";
import { WeightedSum } from "./figure.tsx";
import { CardTitle, FloatingCard } from "./floating-card.tsx";
import { MethodologyLink } from "./methodology-link.tsx";
import { countCells, formatArea, sumRangeText } from "./text.ts";
import { usePanelFocus } from "./use-panel-focus.ts";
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
  const { title } = usePanelFocus();
  const bands = bandCount(layer.parameters.bandScale);
  const { km2, lowest, highest } = zoneSummary(layer, zone);

  return (
    <FloatingCard
      ref={ref}
      titleId={titleId}
      {...bandTone(zone.band, bands)}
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
      <CardTitle ref={title} id={titleId}>
        {bandPhrase(zone.band, bands)}
      </CardTitle>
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
