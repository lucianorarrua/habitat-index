import { bandCount, habitabilityScore, type HabitabilityCell } from "@habitat/shared";
import { type Ref, useId } from "react";
import { PRICE_BANDS } from "./bands.ts";
import { NON_RESIDENTIAL_TITLE, NonResidentialText } from "./cell-card.tsx";
import { securityTitle } from "./cell-panel.tsx";
import { CellSample } from "./cell-sample.tsx";
import { findCell } from "./cells.ts";
import { CrossSources } from "./cross-sources.tsx";
import { Figure } from "./figure.tsx";
import { CardTitle, FloatingCard } from "./floating-card.tsx";
import { colorOfCross, combinationOf, type Crossed, crossPhrase, isCrossed, type PriceWeight, weightsOf } from "./habitability.ts";
import { DWELLINGS_TEXT, formatPrice, isPriced, noPriceText } from "./housing-cost-layer.ts";
import { usePanelFocus } from "./use-panel-focus.ts";

type Props = PriceWeight & {
  ref: Ref<HTMLElement>;
  cell: HabitabilityCell;
  /** "Cerca de…", when the Incidents tell it. */
  name: string | null;
  crossed: Crossed;
  onClose: () => void;
};

/** The two data of a Cell and what comes of crossing them, its score included, or which one it lacks. */
export function HabitabilityCellPanel({ ref, cell, name, crossed, priceWeight, onClose }: Props) {
  const titleId = useId();
  const { title } = usePanelFocus();
  return (
    <FloatingCard
      ref={ref}
      titleId={titleId}
      // The colour stays in the hexagon: on some of the nine no text can be read.
      tone="bg-joint text-ink"
      closeLabel="Cerrar el panel"
      onClose={onClose}
      header={
        <>
          <CellSample cell={{ h3: cell.h3, status: cell.status, color: colorOfCross(cell) }} />
          <p className="flex-1">
            <span className="block font-semibold">Hechos y precio</span>
            {name}
          </p>
        </>
      }
    >
      <CardTitle ref={title} id={titleId} className="mb-4">
        {titleOf(cell)}
      </CardTitle>
      {cell.status === "non_residential" ? (
        <NonResidentialText {...crossed.security.parameters} />
      ) : (
        <>
          {cell.status === "insufficient_data" && <p className="mb-4">Sin los dos datos, este hexágono no entra en el cruce ni lleva puntaje.</p>}
          <dl className="grid gap-4">
            <Score cell={cell} priceWeight={priceWeight} />
            <BothData h3={cell.h3} crossed={crossed} />
          </dl>
        </>
      )}
      <p className="mt-5">
        <CrossSources housing={crossed.housing} />
      </p>
    </FloatingCard>
  );
}

function titleOf(cell: HabitabilityCell): string {
  if (isCrossed(cell)) return crossPhrase(combinationOf(cell));
  if (cell.status === "non_residential") return NON_RESIDENTIAL_TITLE;
  if (!cell.incidents && !cell.price) return "Faltan los dos datos: hechos y precio";
  return `Falta el dato de ${cell.incidents ? "precio" : "hechos"}`;
}

/** Always with which way it goes and the weights it comes from: on a phone, their control is in another sheet. */
function Score({ cell, priceWeight }: PriceWeight & { cell: HabitabilityCell }) {
  const score = habitabilityScore(cell, priceWeight);
  if (score === null) return null;
  const weights = weightsOf(priceWeight);
  return (
    <Figure
      label="Puntaje"
      value={`${Math.round(score)} de 100`}
      note={`Más alto es menos hechos y precio más bajo, según el peso que elegiste: hechos ${weights.incidents}, precio ${weights.price}.`}
    />
  );
}

const WITHOUT_BAND = "Sin franja";

/** Each datum in the words of its own Layer, with why it is missing when it is. */
function BothData({ h3, crossed: { security, housing } }: { h3: string; crossed: Crossed }) {
  const incidents = findCell(security, h3);
  const price = findCell(housing.byDwellingType.all, h3);
  const [securityBands, priceBands] = [bandCount(security.parameters.bandScale), bandCount(housing.parameters.bandScale)];
  return (
    <>
      {incidents && (
        <Figure
          label="Hechos"
          value={incidents.band === null ? WITHOUT_BAND : `Franja ${incidents.band} de ${securityBands}`}
          note={`${securityTitle(incidents, securityBands)}.`}
        />
      )}
      {price && isPriced(price) ? (
        <Figure
          label="Precio"
          value={`Franja ${price.band} de ${priceBands}`}
          note={`${PRICE_BANDS.phrase(price.band, priceBands)}. ${formatPrice(price.medianUsdPerM2)} por m², con ${DWELLINGS_TEXT.all}.`}
        />
      ) : (
        <Figure label="Precio" value={WITHOUT_BAND} note={`${noPriceText("all")}.`} />
      )}
    </>
  );
}
