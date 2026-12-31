import { topCells } from "@habitat/shared";
import { useId, useMemo, useRef } from "react";
import { type CellNames, cellName, unnamedText } from "./cell-rows.tsx";
import { type Combination, combinationOf, crossColor, type Crossed, crossPhrase, type PriceWeight, scoreText } from "./habitability.ts";

const COUNT = 10;

export type TopCellsProps = PriceWeight &
  CellNames & {
    /** The Cell chosen on the map, if any. */
    chosen: string | undefined;
    onSelect: (h3: string) => void;
    /** Loads again what names the Cells, when it could not be loaded. */
    onRetryNames?: (() => void) | undefined;
  };

/** The Cells with the highest score for the chosen weight, each one a way to it on the map. On the shell's green. */
export function TopCells({ crossed, priceWeight, nameOf, namesStatus, chosen, onSelect, onRetryNames }: TopCellsProps & { crossed: Crossed }) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const ranking = useMemo(() => topCells(crossed.cells, priceWeight, COUNT), [crossed, priceWeight]);
  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} ref={title} tabIndex={-1} className="text-label font-semibold outline-none">
        Hexágonos con más puntaje
      </h2>
      <p className="mt-1 text-label text-shell-muted">Según el peso que elegiste. Al tocar uno, se ve en el mapa.</p>
      <div role="status">{namesStatus && <p className="mt-2 text-label">{unnamedText(namesStatus)}</p>}</div>
      {onRetryNames && (
        <button
          type="button"
          className="mt-2 h-11 rounded-control bg-surface px-4 font-semibold text-shell"
          onClick={() => {
            onRetryNames();
            // This button goes away: the focus stays in the list.
            title.current?.focus({ preventScroll: true });
          }}
        >
          Reintentar
        </button>
      )}
      <ol className="mt-2">
        {ranking.map(({ cell, score }, i) => (
          <Row
            key={cell.h3}
            h3={cell.h3}
            place={i + 1}
            name={cellName(nameOf(cell.h3), namesStatus)}
            combination={combinationOf(cell)}
            score={score}
            isChosen={cell.h3 === chosen}
            onSelect={onSelect}
          />
        ))}
      </ol>
    </section>
  );
}

type RowProps = { h3: string; place: number; name: string; combination: Combination; score: number; isChosen: boolean; onSelect: (h3: string) => void };

function Row({ h3, place, name, combination, score, isChosen, onSelect }: RowProps) {
  return (
    <li className="border-t border-shell-muted/30">
      <button
        type="button"
        data-ranked={h3}
        aria-current={isChosen || undefined}
        className={`-mx-2 flex min-h-11 w-[calc(100%+1rem)] gap-2 rounded-control px-2 py-2 text-left tabular-nums ${isChosen ? "bg-surface text-shell" : "hover:bg-shell-deep"}`}
        onClick={() => onSelect(h3)}
      >
        <span className="w-5 shrink-0">
          {place}
          <span className="sr-only">. </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex justify-between gap-3 font-semibold">
            <span className="min-w-0">
              {name}
              <span className="sr-only">. </span>
            </span>
            <span className="shrink-0">
              <span className="sr-only">Puntaje: </span>
              {scoreText(score)}
              <span className="sr-only">. </span>
            </span>
          </span>
          <span className={`flex gap-2 text-label ${isChosen ? "" : "text-shell-muted"}`}>
            {/* The joint around it, as in the legend: some of the nine are close to the green. */}
            <span className="mt-[3px] h-3.5 w-5 shrink-0 border border-ground forced-color-adjust-none" style={{ backgroundColor: crossColor(combination) }} aria-hidden />
            {crossPhrase(combination)}
          </span>
        </span>
      </button>
    </li>
  );
}
