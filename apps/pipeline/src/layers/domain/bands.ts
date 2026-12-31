import { type BandScale, bandCount } from "@habitat/shared";

/** How many of the `sorted` values are lower than this one or, with `orEqual`, not higher. */
function countBelow(sorted: number[], value: number, orEqual: boolean): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (sorted[middle]! < value || (orEqual && sorted[middle] === value)) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * What tells the Band (Franja) of a value on the scale that the `values` of a Layer make. The highest Band holds the
 * lowest values: in the security index, the safest. Equal values always share a Band, even if that leaves another
 * empty: under a scale of quantiles or of shares, a group of equal values goes to the Band of its middle position. A
 * value that is not one of the Layer's gets the Band of the position it would take among them, and does not move the scale.
 */
export function bandingOf(values: number[], scale: BandScale): (value: number) => number {
  const bands = bandCount(scale);
  if (scale.kind === "cuts") return (value) => bands - scale.cuts.filter((cut) => cut <= value).length;

  // Where each Band but the lowest one starts, counting from the lowest value, in parts of `whole`.
  const whole = scale.kind === "quantiles" ? scale.count : 100;
  const sizes = scale.kind === "quantiles" ? Array.from({ length: scale.count }, () => 1) : scale.shares.toReversed();
  let reached = 0;
  const starts = sizes.slice(0, -1).map((size) => (reached += size));

  const sorted = values.toSorted((a, b) => a - b);
  return (value) => {
    const start = countBelow(sorted, value, false);
    const end = countBelow(sorted, value, true);
    // Over 2n rather than n, so the middle position is a whole number and no rounding moves a value across a cut.
    return bands - starts.filter((from) => (start + end) * whole >= from * 2 * sorted.length).length;
  };
}

/** The Band of each value of a Layer, in the same order (see `bandingOf`). */
export const bandsOf = (values: number[], scale: BandScale): number[] => values.map(bandingOf(values, scale));
