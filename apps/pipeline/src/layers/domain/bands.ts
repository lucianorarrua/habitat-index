import { type BandScale, bandCount } from "@habitat/shared";

/**
 * The Band (Franja) of each weighted sum, in the same order. The highest Band is the safest, so it holds the
 * lowest sums. Equal sums always share a Band, even if that leaves another empty: under a scale of quantiles, a
 * group of equal sums goes to the quantile of its middle position.
 */
export function bandsOf(sums: number[], scale: BandScale): number[] {
  const bands = bandCount(scale);
  if (scale.kind === "cuts") return sums.map((sum) => bands - scale.cuts.filter((cut) => cut <= sum).length);

  const bySum = new Map<number, number>();
  const sorted = [...sums].sort((a, b) => a - b);
  for (let start = 0; start < sorted.length; ) {
    const sum = sorted[start]!;
    let end = start;
    while (sorted[end] === sum) end += 1;
    // Over 2n rather than n, so the middle position is a whole number and no rounding moves a sum across a cut.
    bySum.set(sum, bands - Math.floor(((start + end) * bands) / (2 * sorted.length)));
    start = end;
  }
  return sums.map((sum) => bySum.get(sum)!);
}
