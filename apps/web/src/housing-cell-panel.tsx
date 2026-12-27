import { bandCount, type DwellingType, type HousingCostCell, type HousingCostLayerExport } from "@habitat/shared";
import type { Ref } from "react";
import { PRICE_BANDS } from "./bands.ts";
import { CellCard, NON_RESIDENTIAL_TITLE, NonResidentialText } from "./cell-card.tsx";
import { findCell, neighborWeightText } from "./cells.ts";
import { formatMonth } from "./dates.ts";
import { Figure } from "./figure.tsx";
import { countListings, DWELLINGS_TEXT, formatPrice, isPriced, LISTINGS_TEXT, type PricedCell } from "./housing-cost-layer.ts";
import { MethodologyLink } from "./methodology-link.tsx";
import { formatNumber } from "./text.ts";
import { usePanelFocus } from "./use-panel-focus.ts";

type Props = {
  ref: Ref<HTMLElement>;
  cell: HousingCostCell;
  /** "Cerca de…", when the Incidents tell it. */
  name: string | null;
  layer: HousingCostLayerExport;
  type: DwellingType;
  onClose: () => void;
};

/** The price of a Cell, or why it has none. */
export function HousingCellPanel({ ref, cell, name, layer, type, onClose }: Props) {
  const { title } = usePanelFocus();
  const { parameters } = layer;
  return (
    <CellCard ref={ref} cell={cell} name={name} look={PRICE_BANDS} bandScale={parameters.bandScale} title={titleOf(cell, type)} titleRef={title} onClose={onClose}>
      {isPriced(cell) ? (
        <Priced cell={cell} layer={layer} type={type} />
      ) : cell.status === "insufficient_data" ? (
        <>
          <p className="mb-3 tabular-nums">{nearbyText(cell.listingCount, type, parameters.neighborRingWeights.length > 0)}</p>
          <p>No quiere decir que el precio sea bajo ni alto.</p>
        </>
      ) : (
        <NonResidentialText {...parameters} />
      )}
      <p className="mt-5">
        Fuente: {LISTINGS_TEXT[layer.listingSource]}. <MethodologyLink part="housing" />
      </p>
    </CellCard>
  );
}

/** How many listings there are, when they are too few. */
function nearbyText(count: number, type: DwellingType, countsNeighbors: boolean): string {
  if (count === 0) return `No hay ninguno en este hexágono${countsNeighbors ? " ni en los que lo rodean" : ""}.`;
  return `Hay ${countListings(count, type)}, de este hexágono${countsNeighbors ? " o de los que lo rodean" : ""}.`;
}

function titleOf(cell: HousingCostCell, type: DwellingType): string {
  if (isPriced(cell)) return `${formatPrice(cell.medianUsdPerM2)} por m²`;
  if (cell.status === "non_residential") return NON_RESIDENTIAL_TITLE;
  return `No hay suficientes avisos${type === "all" ? "" : ` de ${DWELLINGS_TEXT[type]}`} cerca para dar un precio`;
}

function Priced({ cell, layer, type }: { cell: PricedCell; layer: HousingCostLayerExport; type: DwellingType }) {
  const { parameters, byDwellingType, month } = layer;
  /** The price of one type in this same Cell, to see what is behind the mixed one. */
  const priceOf = (of: DwellingType) => {
    const own = findCell(byDwellingType[of], cell.h3);
    return own && isPriced(own) ? formatPrice(own.medianUsdPerM2) : "sin datos suficientes";
  };
  return (
    <>
      <p className="mb-4">
        {PRICE_BANDS.phrase(cell.band, bandCount(parameters.bandScale))}
        {type !== "all" && `, solo con ${DWELLINGS_TEXT[type]}`}.
      </p>
      {type === "all" && (
        <ul className="mb-5 border-y border-joint py-2 tabular-nums">
          <li>Casas: {priceOf("house")}</li>
          <li>Departamentos: {priceOf("apartment")}</li>
        </ul>
      )}
      <dl className="grid gap-4">
        <div>
          <dt className="text-label font-semibold">Qué es</dt>
          <dd className="text-ink-soft">Mediana del precio pedido de venta: la mitad de los avisos pide menos y la otra mitad, más.</dd>
        </div>
        <Figure label="Avisos que cuentan" value={formatNumber(cell.listingCount)} note={`${neighborWeightText(parameters.neighborRingWeights)}.`} />
        <div className="flex justify-between gap-4">
          <dt className="text-label font-semibold">Mes</dt>
          <dd>{formatMonth(month)}</dd>
        </div>
      </dl>
    </>
  );
}
