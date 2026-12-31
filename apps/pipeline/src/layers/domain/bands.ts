import { type BandScale, bandCount } from "@habitat/shared";

/**
 * The Band (Franja) of each value of a Layer, in the same order. The highest Band holds the lowest values: in the
 * security index, the safest. Equal values always share a Band, even if that leaves another empty: under a scale of
 * quantiles or of shares, a group of equal values goes to the Band of its middle position.
 */
export function bandsOf(values: number[], scale: BandScale): number[] {
  const bands = bandCount(scale);
  if (scale.kind === "cuts") return values.map((value) => bands - scale.cuts.filter((cut) => cut <= value).length);

  // Where each Band but the lowest one starts, counting from the lowest value, in parts of `whole`.
  const whole = scale.kind === "quantiles" ? scale.count : 100;
  const sizes = scale.kind === "quantiles" ? Array.from({ length: scale.count }, () => 1) : scale.shares.toReversed();
  let reached = 0;
  const starts = sizes.slice(0, -1).map((size) => (reached += size));

  const byValue = new Map<number, number>();
  const sorted = [...values].sort((a, b) => a - b);
  for (let start = 0; start < sorted.length; ) {
    const value = sorted[start]!;
    let end = start;
    while (sorted[end] === value) end += 1;
    // Over 2n rather than n, so the middle position is a whole number and no rounding moves a value across a cut.
    byValue.set(value, bands - starts.filter((from) => (start + end) * whole >= from * 2 * sorted.length).length);
    start = end;
  }
  return values.map((value) => byValue.get(value)!);
}
