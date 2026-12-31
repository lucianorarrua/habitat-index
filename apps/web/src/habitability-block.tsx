import { CrossSources } from "./cross-sources.tsx";
import { CrossTable } from "./cross-table.tsx";
import { formatMonth } from "./dates.ts";
import { CROSS_LOAD_ERROR_MESSAGE, CROSS_LOADING_MESSAGE, type Crossed, noCrossMessage } from "./habitability.ts";
import { UnbandedSamples } from "./layer-legend.tsx";
import { TopCells, type TopCellsProps } from "./top-cells.tsx";
import type { Load } from "./use-export.ts";
import { WeightSlider } from "./weight-slider.tsx";

type Props = TopCellsProps & { load: Load<Crossed>; onPriceWeightChange: (priceWeight: number) => void; onRetry: () => void };

/** What the panel has with the habitability Layer: what the colours mean, how much each datum weighs in the score, and the Cells with the highest one. */
export const HabitabilityBlock = ({ load, onPriceWeightChange, onRetry, ...ranking }: Props) => (
  <section aria-label="Habitabilidad">
    <p tabIndex={-1} data-layer-status className="text-label text-shell-muted outline-none" role="status">
      {load.status === "loading" && CROSS_LOADING_MESSAGE}
      {load.status === "failed" && CROSS_LOAD_ERROR_MESSAGE}
    </p>
    {load.status === "failed" && (
      <button type="button" className="mt-2 h-11 rounded-control bg-surface px-4 font-semibold text-shell" onClick={onRetry}>
        Reintentar
      </button>
    )}
    {load.status === "ready" && (
      <div className="flex flex-col gap-6">
        {/* Before the ranking, which is long: the map cannot be read without them. */}
        <CrossColors crossed={load.data} />
        {/* When no Cell has both data there is no score to weigh. */}
        {!noCrossMessage(load.data) && (
          <>
            <WeightSlider priceWeight={ranking.priceWeight} onPriceWeightChange={onPriceWeightChange} />
            <TopCells crossed={load.data} {...ranking} />
          </>
        )}
        <CrossNotes crossed={load.data} />
      </div>
    )}
  </section>
);

function CrossColors({ crossed }: { crossed: Crossed }) {
  const noCross = noCrossMessage(crossed);
  return (
    <div className="text-label text-shell-muted">
      {noCross ? <p className="text-surface">{noCross}</p> : <CrossTable />}
      <UnbandedSamples insufficient="Falta el dato de hechos o de precio" />
    </div>
  );
}

/** What each level is and what is compared, with where the data come from. */
function CrossNotes({ crossed: { security, housing } }: { crossed: Crossed }) {
  return (
    <div className="text-label text-shell-muted">
      <p>
        Cada nivel es un tercio de los hexágonos que tienen ese dato. En los hechos cuentan también la gravedad y la antigüedad; el precio es el pedido
        de venta de casas y departamentos, por m² cubierto.
      </p>
      <p className="mt-3">
        Compara partes de Gran Santa Fe entre sí, con los hechos de los últimos {security.parameters.cutoffMonths} meses y los avisos activos en{" "}
        {formatMonth(housing.month)}.
      </p>
      <p className="mt-3 [&_a]:text-surface">
        <CrossSources housing={housing} />
      </p>
    </div>
  );
}
