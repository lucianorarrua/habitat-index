import { CRIME_TYPE_CODES, CRIME_TYPES, type CrimeType, type IncidentExport, type SecurityIndexParameters, TAXONOMY_VERSION } from "@habitat/shared";
import type { LayerAreaRepository } from "../domain/ports.ts";
import { ageWeight, type ComputedCell, type WeightedIncident } from "../domain/security-index.ts";
import { countedIncidents, isPlacedByNeighborhood, securityIndexInputs } from "./export-security-layer.ts";

/** The radius tried on the Incidents known only by neighborhood when the index leaves them out. */
export const NEIGHBORHOOD_RADIUS_METERS = 800;

/** What a trial changes in the Cells that have a Band today. */
export type BandChanges = {
  /** How many get another Band. One left with no Band is not among them. */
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
    /** Those that enter the index plus those known only by neighborhood, whether they enter it or not. */
    measured: number;
    /** The days of the first and the last one measured; null when there is none. */
    from: string | null;
    to: string | null;
    /** The exported ones left out of both: past the cutoff, of a crime type with no severity, or anywhere on their street though the note says where. */
    weighNothing: number;
  };
  parameters: SecurityIndexParameters;
  /** The radius tried on the Incidents known only by neighborhood instead of the configured one; 0 leaves them out. */
  neighborhoodRadiusMeters: number;
  /** The version of the taxonomy that the severities belong to. */
  taxonomyVersion: number;
  cells: { total: number; banded: number };
  /** The Incidents known only by neighborhood, and what counting them with the radius tried would change. */
  neighborhood: { incidents: number; percent: number | null; cellsGainingBand: number; cellsLosingBand: number; changes: BandChanges; note: string };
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
    const after = bandAfter.get(h3) ?? band!;
    const shift = after - band!;
    if (shift !== 0) byShift.set(shift, (byShift.get(shift) ?? 0) + 1);
  }
  const shifts = [...byShift].map(([bands, cells]) => ({ bands, cells })).sort((a, b) => a.bands - b.bands);
  const cells = shifts.reduce((sum, shift) => sum + shift.cells, 0);
  return { cells, percent: percentOf(cells, banded.length), shifts };
}

const cellsMoved = ({ up, down }: SeverityTrials): number => up.cells + down.cells;
const bandsMoved = ({ up, down }: SeverityTrials): number => [...up.shifts, ...down.shifts].reduce((sum, { bands, cells }) => sum + Math.abs(bands) * cells, 0);

/**
 * Measures, over an Incidents export, two choices of the security index: how the Incidents known only by neighborhood
 * count, and how much the map depends on each severity (Gravedad). For the first it tries another radius, by default
 * leaving them out when they count and counting them when they do not. It computes the index as the exported Layer does
 * and writes nothing.
 */
export const analyzeSecurityIndex =
  (areas: LayerAreaRepository, configured: SecurityIndexParameters) =>
  async (incidentExport: IncidentExport, { radiusMeters }: { radiusMeters?: number } = {}): Promise<SecurityIndexAnalysis> => {
    const { urbanArea, generatedAt, incidents: exported } = incidentExport;
    const { parameters, counted, grid, compute } = await securityIndexInputs(areas, configured)(incidentExport);
    const weighs = ({ occurredOn }: WeightedIncident) => ageWeight(occurredOn, generatedAt, parameters) > 0;
    const triedRadius = radiusMeters ?? (parameters.neighborhoodRadiusMeters === 0 ? NEIGHBORHOOD_RADIUS_METERS : 0);
    const withRadius = (neighborhoodRadiusMeters: number) => countedIncidents(exported, grid.cells, { ...parameters, neighborhoodRadiusMeters });
    const byNeighborhood = new Set(exported.filter(isPlacedByNeighborhood).map(({ id }) => id));
    const indexed = counted.filter(weighs);
    // How they are placed is not looked at here, so any radius that counts them does.
    const known = withRadius(parameters.neighborhoodRadiusMeters || triedRadius).filter(weighs);
    const neighborhoodOnly = known.filter(({ id }) => byNeighborhood.has(id));
    const days = known.map(({ occurredOn }) => occurredOn).sort();

    const today = compute(counted);
    const isBanded = ({ status }: ComputedCell) => status === "banded";
    const banded = new Set(today.filter(isBanded).map(({ h3 }) => h3));
    const tried = compute(withRadius(triedRadius));
    const bandedWhenTried = new Set(tried.filter(isBanded).map(({ h3 }) => h3));

    const typeOf = new Map(exported.map(({ id, crimeType }) => [id, crimeType]));
    const trials = (moved: ReadonlySet<CrimeType>): SeverityTrials => {
      const by = (step: number) =>
        changesBetween(today, compute(counted.map((incident) => (moved.has(typeOf.get(incident.id)!) ? { ...incident, severity: incident.severity + step } : incident))));
      return { up: by(1), down: by(-1) };
    };

    return {
      urbanArea,
      generatedAt,
      incidents: { measured: known.length, from: days[0] ?? null, to: days.at(-1) ?? null, weighNothing: exported.length - known.length },
      parameters,
      neighborhoodRadiusMeters: triedRadius,
      taxonomyVersion: TAXONOMY_VERSION,
      cells: { total: today.length, banded: banded.size },
      neighborhood: {
        incidents: neighborhoodOnly.length,
        percent: percentOf(neighborhoodOnly.length, known.length),
        cellsGainingBand: [...bandedWhenTried].filter((h3) => !banded.has(h3)).length,
        cellsLosingBand: [...banded].filter((h3) => !bandedWhenTried.has(h3)).length,
        changes: changesBetween(today, tried),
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
