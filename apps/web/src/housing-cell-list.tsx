import type { DwellingType, HousingCostLayerExport } from "@habitat/shared";
import { useMemo } from "react";
import { PRICE_BANDS } from "./bands.ts";
import { CellRow, Group, UNNAMED_CELL } from "./cell-rows.tsx";
import { formatMonth } from "./dates.ts";
import { countListings, DWELLINGS_TEXT, formatPrice, listPrices, noPricesMessage, pricesOf } from "./housing-cost-layer.ts";
import { DwellingSelector } from "./layer-controls.tsx";
import { PricesSource } from "./prices-source.tsx";
import { countCells, formatNumber } from "./text.ts";

type Props = {
  layer: HousingCostLayerExport;
  type: DwellingType;
  onTypeChange: (type: DwellingType) => void;
  /** "Cerca de…", when the Incidents tell it. */
  nameOf: (h3: string) => string | null;
  /** What the visitor reads while what names the Cells, which is not in this Layer, is not loaded. */
  namesStatus: string | undefined;
  onSelect: (h3: string) => void;
};

/** The housing cost Layer without the map: its Cells by Band, each one a way into its panel. */
export function HousingCellList({ layer, type, onTypeChange, nameOf, namesStatus, onSelect }: Props) {
  const { bands, insufficient, nonResidential } = useMemo(() => listPrices(pricesOf(layer, type)), [layer, type]);
  const noPrices = noPricesMessage(layer.byDwellingType[type], type);

  return (
    <>
      <div className="mb-4">
        <DwellingSelector value={type} onChange={onTypeChange} tone="surface" />
      </div>
      <p className="mb-6 text-ink-soft">
        Hexágonos de Gran Santa Fe, del precio más alto al más bajo. Es el precio pedido de venta de {DWELLINGS_TEXT[type]}, en dólares por m² cubierto
        (mediana), con los avisos activos en {formatMonth(layer.month)}.
      </p>
      {namesStatus && <p className="mb-6">{namesStatus} Hasta que carguen, los hexágonos no dicen cerca de qué están.</p>}
      {noPrices ? (
        <p className="mb-6">{noPrices}</p>
      ) : (
        bands.map(({ band, cells }) => (
          <Group key={band} title={`Franja ${band} de ${bands.length}`} color={PRICE_BANDS.color(band, bands.length)} note={PRICE_BANDS.phrase(band, bands.length)}>
            {cells.length > 0 ? (
              <ul>
                {cells.map(({ h3, medianUsdPerM2, listingCount }) => (
                  <CellRow
                    key={h3}
                    name={nameOf(h3) ?? (namesStatus ? "Hexágono" : UNNAMED_CELL)}
                    facts={`${formatPrice(medianUsdPerM2)} por m². ${countListings(listingCount)} ${listingCount === 1 ? "cuenta" : "cuentan"}.`}
                    onOpen={() => onSelect(h3)}
                  />
                ))}
              </ul>
            ) : (
              <p className="border-t border-joint py-2">Ningún hexágono.</p>
            )}
          </Group>
        ))
      )}
      {insufficient + nonResidential > 0 && <p className="mb-4 tabular-nums">{withoutPriceText(insufficient, nonResidential)}</p>}
      <p>
        <PricesSource layer={layer} />
      </p>
    </>
  );
}

/** How many Cells have no price, and why. */
function withoutPriceText(insufficient: number, nonResidential: number): string {
  const total = insufficient + nonResidential;
  const reasons = [
    insufficient > 0 && `${formatNumber(insufficient)} porque no hay suficientes avisos cerca`,
    nonResidential > 0 && `${formatNumber(nonResidential)} porque casi no hay viviendas`,
  ].filter(Boolean);
  return `${countCells(total)} no ${total === 1 ? "tiene" : "tienen"} precio: ${reasons.join(" y ")}.`;
}
