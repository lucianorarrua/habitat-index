import { type BandScale, bandCount } from "@habitat/shared";

/**
 * The Band (Franja) of each value of a Layer, in the same order. The highest Band holds the lowest values: in the
 * security index, the safest. Equal values always share a Band, even if that leaves another empty: under a scale of
 * quantiles, a group of equal values goes to the quantile of its middle position.
 */
export function bandsOf(values: number[], scale: BandScale): number[] {
  const bands = bandCount(scale);
  if (scale.kind === "cuts") return values.map((value) => bands - scale.cuts.filter((cut) => cut <= value).length);

  const byValue = new Map<number, number>();
  const sorted = [...values].sort((a, b) => a - b);
  for (let start = 0; start < sorted.length; ) {
    const value = sorted[start]!;
    let end = start;
    while (sorted[end] === value) end += 1;
    // Over 2n rather than n, so the middle position is a whole number and no rounding moves a value across a cut.
    byValue.set(value, bands - Math.floor(((start + end) * bands) / (2 * sorted.length)));
    start = end;
  }
  return values.map((value) => byValue.get(value)!);
}
