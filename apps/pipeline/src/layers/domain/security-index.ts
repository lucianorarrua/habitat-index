import { ageInMonths, type CellStatus, type SecurityIndexParameters, weightAtAge } from "@habitat/shared";
import { gridDiskDistances } from "h3-js";
import { bandsOf } from "./bands.ts";
import type { LayerGrid } from "./grid.ts";

/** An Incident as the index counts it. */
export type WeightedIncident = {
  id: string;
  severity: number;
  occurredOn: string;
  /** The Cells it is placed in and its share in each. One with a known place is whole (share 1) in a single Cell. */
  placedIn: { cell: string; share: number }[];
};

/** What an Incident adds to a Cell's weighted sum. */
export type Contribution = { id: string; contribution: number };

/** A Cell with everything that counts in it: every contribution, from most to least. */
export type ComputedCell = { h3: string; contributions: Contribution[] } & (
  | { status: Extract<CellStatus, "banded">; band: number; weightedSum: number }
  | { status: Exclude<CellStatus, "banded">; band: null; weightedSum: null }
);

/**
 * Weights and their sums are kept to six decimals, so that sums that are equal on paper are equal here too,
 * whatever order they were added in: a tie never splits between Bands, and a minimum met exactly is met.
 */
const rounded = (value: number): number => Math.round(value * 1e6) / 1e6;

const total = (values: number[]): number => rounded(values.reduce((sum, value) => sum + value, 0));

/** How much an Incident still counts (Peso por antigüedad): it halves every half-life and is 0 past the cutoff. */
export function ageWeight(occurredOn: string, at: string, { halfLifeMonths, cutoffMonths }: SecurityIndexParameters): number {
  const age = ageInMonths(occurredOn, at);
  return age > cutoffMonths ? 0 : weightAtAge(age, halfLifeMonths);
}

/**
 * The security index (Índice de seguridad) of every Cell of `grid` as of the instant `at`. A pure function: the same
 * computation serves the exported Layer and any analysis that alters the Incidents, their severities or the parameters.
 *
 * Each Incident adds severity × age weight × ring weight to its Cell and its neighbors, a plain sum that is not
 * averaged over the neighbors. A Cell whose data, the same sum without the severity, is under the minimum gets no
 * Band and does not take part in the scale. Neither does a non-residential one, whatever its data; the Incidents in
 * it still count for its neighbors. An Incident whose contribution to a Cell rounds to 0 does not count there at all.
 */
export function computeSecurityIndex({ cells: grid, nonResidential }: LayerGrid, incidents: WeightedIncident[], parameters: SecurityIndexParameters, at: string): ComputedCell[] {
  const nearby = weighNearby(grid, incidents, parameters, at);
  const cells = [...nearby].map(([h3, near]) => {
    const counted = near
      .map(({ id, severity, weight }) => ({ id, weight, contribution: rounded(severity * weight) }))
      .filter(({ contribution }) => contribution > 0)
      .sort((a, b) => b.contribution - a.contribution || (a.id < b.id ? -1 : 1));
    const contributions = counted.map(({ id, contribution }) => ({ id, contribution }));
    const enoughData = total(counted.map(({ weight }) => weight)) >= parameters.minWeightedData;
    return { h3, contributions, enoughData, weightedSum: total(contributions.map(({ contribution }) => contribution)) };
  });
  const banded = cells.filter(({ h3, enoughData }) => enoughData && !nonResidential.has(h3));
  const bands = bandsOf(banded.map(({ weightedSum }) => weightedSum), parameters.bandScale);
  const bandOf = new Map(banded.map(({ h3 }, i) => [h3, bands[i]!]));

  return cells.map(({ h3, contributions, weightedSum }): ComputedCell => {
    const band = bandOf.get(h3);
    if (band !== undefined) return { h3, status: "banded", band, weightedSum, contributions };
    return { h3, status: nonResidential.has(h3) ? "non_residential" : "insufficient_data", band: null, weightedSum: null, contributions };
  });
}

type Nearby = { id: string; severity: number; weight: number };

/** The Incidents that count in each Cell, its own and its neighbors', with their weight there: age × ring × share. */
function weighNearby(grid: Iterable<string>, incidents: WeightedIncident[], parameters: SecurityIndexParameters, at: string): Map<string, Nearby[]> {
  const ringWeights = [1, ...parameters.neighborRingWeights];
  const nearby = new Map<string, Nearby[]>([...grid].map((cell) => [cell, []]));
  for (const { id, severity, occurredOn, placedIn } of incidents) {
    const age = ageWeight(occurredOn, at, parameters);
    if (age === 0) continue;
    // One placed in several Cells may reach the same one from more than one of them: it still counts there once.
    const reached = new Map<string, number>();
    for (const { cell, share } of placedIn) {
      gridDiskDistances(cell, ringWeights.length - 1).forEach((ring, distance) => {
        for (const neighbor of ring) reached.set(neighbor, (reached.get(neighbor) ?? 0) + age * ringWeights[distance]! * share);
      });
    }
    for (const [cell, weight] of reached) nearby.get(cell)?.push({ id, severity, weight });
  }
  return nearby;
}
