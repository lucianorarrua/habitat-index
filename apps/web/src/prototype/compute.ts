// PROTOTYPE (#45), never on main. It runs the pipeline's own computation in the browser, with another configuration.
import type { IncidentExport, LayerSource, SecurityIndexParameters, SecurityLayerExport } from "@habitat/shared";
import { exportSecurityLayer, securityIndexInputs } from "../../../pipeline/src/layers/application/export-security-layer.ts";
import type { AreaPolygon } from "../../../pipeline/src/layers/domain/grid.ts";
import type { LayerAreaRepository } from "../../../pipeline/src/layers/domain/ports.ts";
import { ageWeight } from "../../../pipeline/src/layers/domain/security-index.ts";
import { zonesOf } from "../../../pipeline/src/layers/domain/zones.ts";

export type Grid = { polygon: AreaPolygon; source: LayerSource; dwellings: Record<string, number>; configured: SecurityIndexParameters };
export type Data = { grid: Grid; incidents: IncidentExport };
export type Choice = { size: number; rings: number; min: number; dwellings: number };

/** What each ring weighs: today's 0.5 for the first, and half of it for the second. */
export const RING_WEIGHTS = [[], [0.5], [0.5, 0.25]];

export async function loadData(urbanArea: string): Promise<Data> {
  const read = async (file: string) => (await fetch(`/data/${urbanArea}/${file}`)).json();
  const [grid, incidents] = await Promise.all([read("prototype-grid.json"), read("incidents.json")]);
  return { grid, incidents };
}

const parametersOf = ({ grid }: Data, { size, rings, min, dwellings }: Choice): SecurityIndexParameters => ({
  ...grid.configured,
  h3Resolution: size,
  neighborRingWeights: RING_WEIGHTS[rings]!,
  minWeightedData: min,
  minDwellingsPerKm2: dwellings,
});

const areasOf = ({ grid }: Data): LayerAreaRepository => ({
  polygon: async () => grid.polygon,
  dwellingDensity: async (_, cells) => ({
    source: grid.source,
    dwellingsPerKm2: new Map([...cells].flatMap((cell) => (cell in grid.dwellings ? [[cell, grid.dwellings[cell]!] as const] : []))),
  }),
});

export const computeLayer = (data: Data, choice: Choice): Promise<SecurityLayerExport> =>
  exportSecurityLayer(areasOf(data), { writeSecurityLayer: async () => {} }, parametersOf(data, choice))(data.incidents);

export type Stats = {
  residential: number;
  nonResidential: number;
  banded: number;
  /** Banded Cells that a single Incident contributes to. */
  single: number;
  /** Banded Cells where one Incident is more than half of the weighted sum, those of `single` included. */
  dominated: number;
  zones: number;
  /** Banded Cells with no neighbor of their Band. */
  alone: number;
  incidents: number;
  from: string;
  to: string;
  /** Incidents that happened in a non-residential Cell. */
  inNonResidential: number;
};

export async function computeStats(data: Data, choice: Choice): Promise<Stats> {
  const { parameters, counted, grid, compute } = await securityIndexInputs(areasOf(data), parametersOf(data, choice))(data.incidents);
  const cells = compute(counted);
  const banded = cells.filter((cell) => cell.status === "banded");
  const zones = zonesOf(cells);
  const weighing = counted.filter(({ occurredOn }) => ageWeight(occurredOn, data.incidents.generatedAt, parameters) > 0);
  const days = weighing.map(({ occurredOn }) => occurredOn).sort();
  return {
    residential: cells.length - grid.nonResidential.size,
    nonResidential: grid.nonResidential.size,
    banded: banded.length,
    single: banded.filter(({ contributions }) => contributions.length === 1).length,
    dominated: banded.filter(({ contributions, weightedSum }) => contributions[0]!.contribution > weightedSum / 2).length,
    zones: zones.length,
    alone: zones.filter((zone) => zone.cells.length === 1).length,
    incidents: weighing.length,
    from: days[0] ?? "",
    to: days.at(-1) ?? "",
    inNonResidential: weighing.filter(({ placedIn }) => grid.nonResidential.has(placedIn[0]!.cell)).length,
  };
}
