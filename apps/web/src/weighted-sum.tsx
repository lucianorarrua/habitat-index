import type { SecurityLayerExport } from "@habitat/shared";
import type { ReactNode } from "react";
import { formatDecimal, rangeText } from "./text.ts";

type Props = {
  layer: SecurityLayerExport;
  /** The same twice, for a single Cell. */
  lowest: number;
  highest: number;
  children?: ReactNode;
};

/** A weighted sum (Suma ponderada), always with which way it goes, contrary to the number of the Band, and with the range of the urban area. */
export function WeightedSum({ layer, lowest, highest, children }: Props) {
  const all = layer.cells.flatMap(({ weightedSum }) => (weightedSum === null ? [] : [weightedSum]));
  const range = rangeText(lowest, highest);
  return (
    <section>
      <h3 className="text-label font-semibold">Suma ponderada</h3>
      <p className="text-title font-semibold tabular-nums">{range === formatDecimal(lowest) ? range : `De ${range}`}</p>
      <p className="tabular-nums">
        Más alta es más hechos cerca, o más graves. En Gran Santa Fe va de {rangeText(Math.min(...all), Math.max(...all))}.
      </p>
      {children}
    </section>
  );
}
