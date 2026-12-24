import { CRIME_TYPE_CODES, CRIME_TYPES, type CrimeType, type IncidentExport, type SecurityIndexParameters, TAXONOMY_VERSION } from "@habitat/shared";
import { spreadOver } from "../domain/grid.ts";
import type { LayerAreaRepository } from "../domain/ports.ts";
import { ageWeight, type ComputedCell, type WeightedIncident } from "../domain/security-index.ts";
import { isPlacedByNeighborhood, securityIndexInputs } from "./export-security-layer.ts";

/** How far a Cell's center may be from the point of an Incident known only by neighborhood to take a part of it. */
export const NEIGHBORHOOD_RADIUS_METERS = 800;

/** What a trial changes in the Cells that have a Band today. */
export type BandChanges = {
  /** How many get another Band. */
  cells: number;
  /** What percentage they are of the Cells with a Band; null when there is none. */
  percent: number | null;
  /** How many Cells move by each number of Bands: a negative one is towards less safe. */
  shifts: { bands: number; cells: number }[];
};

/** The trials that raise and lower a severity by one. */
export type SeverityTrials = { up: BandChanges; down: BandChanges };

/** Its first fields say what was measured and how, so that it can be compared with a later one. */
export type SecurityIndexAnalysis = {
  urbanArea: string;
  generatedAt: string;
  incidents: {
    /** Those that enter the index plus those that would, known only by neighborhood. */
    measured: number;
    /** The days of the first and the last one measured; null when there is none. */
    from: string | null;
    to: string | null;
    /** The exported ones left out of both: past the cutoff, or of a crime type with no severity. */
    weighNothing: number;
  };
  parameters: SecurityIndexParameters;
  neighborhoodRadiusMeters: number;
  /** The version of the taxonomy that the severities belong to. */
  taxonomyVersion: number;
  cells: { total: number; banded: number };
  /** The Incidents known only by neighborhood, and what spreading them over the Cells around their point would change. */
  neighborhood: { incidents: number; percent: number | null; cellsGainingBand: number; changes: BandChanges; note: string };
  sensitivity: {
    /** Every intermediate severity moved at once. */
    allTogether: SeverityTrials;
    /** Each crime type moved alone, from the one that moves the map the most to the one that moves it the least. */
    byCrimeType: ({ crimeType: CrimeType; severity: number; incidents: number } & SeverityTrials)[];
  };
};

const NEIGHBORHOOD_NOTE =
  "An approximation: there are no polygons of the neighborhoods, so each Incident is split in equal parts among the Cells with their center within the radius of its point, or stays whole in the point's Cell when there is none.";

/** The crime types whose severity moves. The homicide (10) and the damage (1) are the fixed ends of the scale. */
const INTERMEDIATE = CRIME_TYPE_CODES.flatMap((crimeType) => {
  const { severity } = CRIME_TYPES[crimeType];
  return severity !== null && severity >= 2 && severity <= 9 ? [{ crimeType, severity }] : [];
});

const percentOf = (part: number, whole: number): number | null => (whole === 0 ? null : Math.round((part / whole) * 1000) / 10);

function changesBetween(before: ComputedCell[], after: ComputedCell[]): BandChanges {
  const bandAfter = new Map(after.map(({ h3, band }) => [h3, band]));
  const banded = before.filter(({ status }) => status === "banded");
  const byShift = new Map<number, number>();
  for (const { h3, band } of banded) {
    const shift = bandAfter.get(h3)! - band!;
    if (shift !== 0) byShift.set(shift, (byShift.get(shift) ?? 0) + 1);
  }
  const shifts = [...byShift].map(([bands, cells]) => ({ bands, cells })).sort((a, b) => a.bands - b.bands);
  const cells = shifts.reduce((sum, shift) => sum + shift.cells, 0);
  return { cells, percent: percentOf(cells, banded.length), shifts };
}

const cellsMoved = ({ up, down }: SeverityTrials): number => up.cells + down.cells;
const bandsMoved = ({ up, down }: SeverityTrials): number => [...up.shifts, ...down.shifts].reduce((sum, { bands, cells }) => sum + Math.abs(bands) * cells, 0);

/**
 * Measures, over an Incidents export, what the security index leaves to decide: what including the Incidents known
 * only by neighborhood would change, and how much the map depends on each severity (Gravedad). It computes the index as
 * the exported Layer does and writes nothing.
 */
export const analyzeSecurityIndex =
  (areas: LayerAreaRepository, configured: SecurityIndexParameters) =>
  async (incidentExport: IncidentExport, { radiusMeters = NEIGHBORHOOD_RADIUS_METERS }: { radiusMeters?: number } = {}): Promise<SecurityIndexAnalysis> => {
    const { urbanArea, generatedAt, incidents: exported } = incidentExport;
    const { parameters, counted, grid, compute } = await securityIndexInputs(areas, configured)(incidentExport);
    const weighs = ({ occurredOn }: WeightedIncident) => ageWeight(occurredOn, generatedAt, parameters) > 0;
    const spread = exported
      .filter(isPlacedByNeighborhood)
      .flatMap(({ id, crimeType, occurredOn, coordinates: [longitude, latitude] }): WeightedIncident[] => {
        const { severity } = CRIME_TYPES[crimeType];
        if (severity === null) return [];
        return [{ id, severity, occurredOn, placedIn: spreadOver(grid.cells, { longitude, latitude }, radiusMeters, parameters.h3Resolution) }];
      })
      .filter(weighs);
    const indexed = counted.filter(weighs);
    const measured = [...indexed, ...spread];
    const days = measured.map(({ occurredOn }) => occurredOn).sort();

    const today = compute(counted);
    const banded = new Set(today.filter(({ status }) => status === "banded").map(({ h3 }) => h3));
    const withSpread = compute([...counted, ...spread]);

    const typeOf = new Map(exported.map(({ id, crimeType }) => [id, crimeType]));
    const trials = (moved: ReadonlySet<CrimeType>): SeverityTrials => {
      const by = (step: number) =>
        changesBetween(today, compute(counted.map((incident) => (moved.has(typeOf.get(incident.id)!) ? { ...incident, severity: incident.severity + step } : incident))));
      return { up: by(1), down: by(-1) };
    };

    return {
      urbanArea,
      generatedAt,
      incidents: { measured: measured.length, from: days[0] ?? null, to: days.at(-1) ?? null, weighNothing: exported.length - measured.length },
      parameters,
      neighborhoodRadiusMeters: radiusMeters,
      taxonomyVersion: TAXONOMY_VERSION,
      cells: { total: today.length, banded: banded.size },
      neighborhood: {
        incidents: spread.length,
        percent: percentOf(spread.length, measured.length),
        cellsGainingBand: withSpread.filter(({ h3, status }) => status === "banded" && !banded.has(h3)).length,
        changes: changesBetween(today, withSpread),
        note: NEIGHBORHOOD_NOTE,
      },
      sensitivity: {
        allTogether: trials(new Set(INTERMEDIATE.map(({ crimeType }) => crimeType))),
        byCrimeType: INTERMEDIATE.map(({ crimeType, severity }) => ({
          crimeType,
          severity,
          incidents: indexed.filter(({ id }) => typeOf.get(id) === crimeType).length,
          ...trials(new Set([crimeType])),
        })).sort((a, b) => cellsMoved(b) - cellsMoved(a) || bandsMoved(b) - bandsMoved(a)),
      },
    };
  };
