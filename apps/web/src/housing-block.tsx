import type { DwellingType, HousingCostLayerExport } from "@habitat/shared";
import { BandRow } from "./band-row.tsx";
import { PRICE_BANDS } from "./bands.ts";
import { formatMonth } from "./dates.ts";
import type { LayerView } from "./ground-layer.ts";
import { DWELLINGS_TEXT, isPriced, LISTINGS_TEXT, noPricesMessage, PRICES_LOAD_ERROR_MESSAGE, PRICES_LOADING_MESSAGE, priceRangeText, pricesOf } from "./housing-cost-layer.ts";
import { DwellingSelector, ViewSelector } from "./layer-controls.tsx";
import { UnbandedSamples } from "./layer-legend.tsx";
import { MethodologyLink } from "./methodology-link.tsx";
import type { Load } from "./use-export.ts";

type Props = {
  layer: Load<HousingCostLayerExport>;
  type: DwellingType;
  onTypeChange: (type: DwellingType) => void;
  view: LayerView;
  onViewChange: (view: LayerView) => void;
  onRetry: () => void;
};

/** What the panel has with the housing cost Layer: its controls and what its colours mean. */
export const HousingBlock = ({ layer, type, onTypeChange, view, onViewChange, onRetry }: Props) => (
  <section aria-label="Índice de costo de vivienda">
    <p tabIndex={-1} data-prices-status className="text-label text-shell-muted outline-none" role="status">
      {layer.status === "loading" && PRICES_LOADING_MESSAGE}
      {layer.status === "failed" && PRICES_LOAD_ERROR_MESSAGE}
    </p>
    {layer.status === "failed" && (
      <>
        <button type="button" className="mt-2 h-11 rounded-control bg-surface px-4 font-semibold text-shell" onClick={onRetry}>
          Reintentar
        </button>
        <p className="mt-3 text-label">
          <MethodologyLink part="housing" />
        </p>
      </>
    )}
    {layer.status === "ready" && (
      <div className="flex flex-col gap-4">
        <DwellingSelector value={type} onChange={onTypeChange} />
        <ViewSelector legend="Ver los precios en" value={view} onChange={onViewChange} />
        <HousingLegend layer={layer.data} type={type} />
      </div>
    )}
  </section>
);

/** What the colours mean, on the shell's green. Each type of dwelling has its own Bands, so they always go with their prices. */
function HousingLegend({ layer, type }: { layer: HousingCostLayerExport; type: DwellingType }) {
  const noPrices = noPricesMessage(layer.byDwellingType[type], type);
  return (
    <div className="text-label text-shell-muted">
      <p className="mb-3">
        Precio pedido de venta de {DWELLINGS_TEXT[type]}, en dólares por m² cubierto (mediana). Avisos activos en {formatMonth(layer.month)}.
      </p>
      {noPrices ? <p className="text-surface">{noPrices}</p> : <PriceScale layer={layer} type={type} />}
      <UnbandedSamples />
      <p className="mt-3">
        Compara partes de Gran Santa Fe entre sí. Fuente: {LISTINGS_TEXT[layer.listingSource]}.{" "}
        <span className="text-surface">
          <MethodologyLink part="housing" />
        </span>
      </p>
    </div>
  );
}

/** The scale of Bands, each with its lowest and its highest price. */
export function PriceScale({ layer, type }: { layer: HousingCostLayerExport; type: DwellingType }) {
  const { parameters, cells } = pricesOf(layer, type);
  const rangeOf = (band: number) => {
    const prices = cells.filter(isPriced).flatMap((cell) => (cell.band === band ? [cell.medianUsdPerM2] : []));
    // Cells with the same price may leave a Band empty.
    return prices.length > 0 ? priceRangeText(Math.min(...prices), Math.max(...prices)) : "Sin hexágonos";
  };
  return <BandRow bandScale={parameters.bandScale} look={PRICE_BANDS} lowest="Precio más bajo" highest="Más alto" noteOf={rangeOf} />;
}
