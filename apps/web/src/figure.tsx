import type { SecurityLayerExport } from "@habitat/shared";
import type { ReactNode } from "react";
import { weightedSumRange } from "./cells.ts";
import { sumRangeText } from "./text.ts";

/** A figure of a panel, with what it means under it. It goes in a `dl`. */
export const Figure = ({ label, value, note }: { label: string; value: string; note: ReactNode }) => (
  <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4">
    <dt className="text-label font-semibold">{label}</dt>
    <dd className="text-title font-semibold tabular-nums">{value}</dd>
    <dd className="col-span-2 text-ink-soft tabular-nums">{note}</dd>
  </div>
);

type WeightedSumProps = { layer: SecurityLayerExport; value: string; children?: ReactNode };

/**
 * A weighted sum (Suma ponderada), always with which way it goes, contrary to the number of the Band, and with the
 * range of the urban area. `children` go on in the same note.
 */
export function WeightedSum({ layer, value, children }: WeightedSumProps) {
  const range = weightedSumRange(layer);
  return (
    <Figure
      label="Suma ponderada"
      value={value}
      note={
        <>
          Más alta es más hechos cerca, o más graves.{range && ` En Gran Santa Fe va de ${sumRangeText(...range)}.`} {children}
        </>
      }
    />
  );
}
