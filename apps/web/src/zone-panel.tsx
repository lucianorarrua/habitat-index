import { bandCount, type BandScale, type HousingCostLayerExport, type DwellingType, type LayerZone, type SecurityLayerExport } from "@habitat/shared";
import { type ReactNode, type Ref, useId } from "react";
import { type BandLook, PRICE_BANDS, SECURITY_BANDS } from "./bands.ts";
import { Figure, WeightedSum } from "./figure.tsx";
import { CardTitle, FloatingCard } from "./floating-card.tsx";
import { DWELLINGS_TEXT, LISTINGS_TEXT, priceRangeText } from "./housing-cost-layer.ts";
import { MethodologyLink } from "./methodology-link.tsx";
import { countCells, formatArea, sumRangeText } from "./text.ts";
import { usePanelFocus } from "./use-panel-focus.ts";
import { zoneArea, zoneRange } from "./zones.ts";

type PanelProps = {
  ref: Ref<HTMLElement>;
  zone: LayerZone;
  /** Opens the panel of the Cell that was tapped. */
  onOpenCell: () => void;
  onClose: () => void;
};

/** What a Zone (Zona) joins and, by its weighted sums, why it has its colour. */
export function ZonePanel({ layer, ...panel }: PanelProps & { layer: SecurityLayerExport }) {
  const range = zoneRange(layer.cells, panel.zone, ({ weightedSum }) => weightedSum);
  return (
    <ZoneCard
      {...panel}
      look={SECURITY_BANDS}
      bandScale={layer.parameters.bandScale}
      opens="Ver los hechos de este punto"
      footer={<MethodologyLink>Cómo se calcula el índice</MethodologyLink>}
    >
      <WeightedSum layer={layer} value={sumRangeText(...range)}>
        {panel.zone.cells.length > 1 && "La zona va del hexágono con la suma más baja al de la más alta. No se suman entre sí: un mismo hecho cuenta en varios."}
      </WeightedSum>
    </ZoneCard>
  );
}

/** The same with the prices of a type of dwelling. */
export function HousingZonePanel({ layer, type, ...panel }: PanelProps & { layer: HousingCostLayerExport; type: DwellingType }) {
  const range = zoneRange(layer.byDwellingType[type].cells, panel.zone, ({ medianUsdPerM2 }) => medianUsdPerM2);
  return (
    <ZoneCard
      {...panel}
      look={PRICE_BANDS}
      bandScale={layer.parameters.bandScale}
      opens="Ver el precio de este punto"
      footer={
        <>
          Fuente: {LISTINGS_TEXT[layer.listingSource]}. <MethodologyLink part="housing" />
        </>
      }
    >
      <Figure
        label="US$ por m²"
        value={priceRangeText(...range)}
        note={`Precio pedido de venta de ${DWELLINGS_TEXT[type]}.${panel.zone.cells.length > 1 ? " La zona va del hexágono con el precio más bajo al del más alto." : ""}`}
      />
    </ZoneCard>
  );
}

type CardProps = PanelProps & { look: BandLook; bandScale: BandScale; opens: string; footer: ReactNode; children: ReactNode };

function ZoneCard({ ref, zone, look, bandScale, opens, footer, onOpenCell, onClose, children }: CardProps) {
  const titleId = useId();
  const { title } = usePanelFocus();
  const bands = bandCount(bandScale);

  return (
    <FloatingCard
      ref={ref}
      titleId={titleId}
      {...look.tone(zone.band, bands)}
      closeLabel="Cerrar el panel"
      onClose={onClose}
      header={
        <p className="flex-1 tabular-nums">
          <span className="block font-semibold">
            Zona de Franja {zone.band} de {bands}
          </span>
          {countCells(zone.cells.length)}, {formatArea(zoneArea(zone))}
        </p>
      }
    >
      <CardTitle ref={title} id={titleId}>
        {look.phrase(zone.band, bands)}
      </CardTitle>
      <p className="mb-4">Una zona junta hexágonos vecinos de la misma franja. No es un barrio ni un límite oficial.</p>
      <dl>{children}</dl>
      <button type="button" className="mt-5 min-h-11 w-full rounded-control bg-shell px-4 font-semibold text-surface hover:bg-shell-deep" onClick={onOpenCell}>
        {opens}
      </button>
      <p className="mt-4">{footer}</p>
    </FloatingCard>
  );
}
