import { bandCount, type DwellingType, type HousingCostCell, type HousingCostLayerExport, type HousingCostParameters } from "@habitat/shared";
import type { Ref } from "react";
import { PRICE_BANDS } from "./bands.ts";
import { CellCard, NON_RESIDENTIAL_TITLE, NonResidentialText } from "./cell-card.tsx";
import { findCell, neighborWeightText, worthText } from "./cells.ts";
import { formatMonth } from "./dates.ts";
import { Figure } from "./figure.tsx";
import { countListings, DWELLINGS_TEXT, formatPrice, isPriced, ofDwellings, type PricedCell } from "./housing-cost-layer.ts";
import { formatWeight } from "./methodology.ts";
import { PricesSource } from "./prices-source.tsx";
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
          <p className="mb-3 tabular-nums">{nearbyText(cell.listingCount, type, parameters)}</p>
          <p>No quiere decir que el precio sea bajo ni alto.</p>
        </>
      ) : (
        <NonResidentialText {...parameters} />
      )}
      <p className="mt-5">
        <PricesSource layer={layer} />
      </p>
    </CellCard>
  );
}

/** How many listings there are, when they are too few, and why: they may be more than the minimum, and weigh less. */
function nearbyText(count: number, type: DwellingType, { neighborRingWeights, minWeightedListings }: HousingCostParameters): string {
  const countsNeighbors = neighborRingWeights.length > 0;
  if (count === 0) return `No hay ninguno en este hexágono${countsNeighbors ? " ni en los que lo rodean" : ""}.`;
  const found = `Hay ${countListings(count, type)}, de este hexágono`;
  if (!countsNeighbors) return `${found}.`;
  return `${found} o de los que lo rodean. Los de alrededor valen ${worthText(neighborRingWeights)}, y entre todos tienen que sumar ${formatWeight(minWeightedListings)} o más.`;
}

function titleOf(cell: HousingCostCell, type: DwellingType): string {
  if (isPriced(cell)) return `${formatPrice(cell.medianUsdPerM2)} por m²`;
  if (cell.status === "non_residential") return NON_RESIDENTIAL_TITLE;
  return `No hay suficientes avisos${ofDwellings(type)} cerca para dar un precio`;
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
          <dd className="text-ink-soft">Mediana del precio pedido de venta: el precio que deja a cada lado la mitad del peso de los avisos.</dd>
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
