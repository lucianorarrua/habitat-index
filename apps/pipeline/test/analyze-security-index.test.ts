import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect, sql } from "@habitat/db";
import type { CrimeType, SecurityIndexParameters } from "@habitat/shared";
import { cellToVertexes, gridDisk, gridRing, latLngToCell, vertexToLatLng } from "h3-js";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { UsageError } from "../src/cli-errors.ts";
import { cellAt, computeSecurityIndex, InvalidLayerParameters, spreadOver } from "../src/layers/index.ts";
import { securityAnalysisText } from "../src/security-analysis-text.ts";
import { analysisRequestFrom } from "../src/settings.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { testDatabaseUrl } from "./env.ts";
import { fakeGeocoder } from "./fake-geocoder.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { AIRE, type Given, givenIncidents, LIVED_IN_EVERYWHERE, livedInOnly } from "./scenario.ts";

const SLUG = "gran-santa-fe";
const NOW = new Date("2026-12-24T15:00:00.000Z");
const TODAY = "2026-12-24";

/** Downtown Santa Fe: every Cell around is inside the urban area. */
const DOWNTOWN = latLngToCell(-31.633, -60.7, 8);
/** A corner of the downtown Cell, about 500 m from the centers of the three Cells that share it. */
const [CORNER_LATITUDE, CORNER_LONGITUDE] = vertexToLatLng(cellToVertexes(DOWNTOWN)[0]!);
const CORNER: [number, number] = [CORNER_LONGITUDE, CORNER_LATITUDE];
const AT_CORNER = gridDisk(DOWNTOWN, 1).filter((cell) => cellToVertexes(cell).includes(cellToVertexes(DOWNTOWN)[0]!));
/** Cells far enough from the corner, and from each other, not to share an Incident at a neighborhood's point. */
const FAR = gridRing(DOWNTOWN, 3).filter((_, i) => i % 3 === 0);

let target: string;
let parameters: SecurityIndexParameters;
const llm = fakeLlm();
const georef = fakeGeocoder();
const pipeline = usePipeline({
  exportDirectory: () => target,
  llm: llm.stages,
  geocoders: [georef.geocoder],
  now: () => NOW,
  urbanArea: {
    ...GRAN_SANTA_FE,
    get securityIndex() {
      return parameters;
    },
  },
});
const given = givenIncidents(pipeline, { llm, georef, today: TODAY });
const { db, close } = connect(testDatabaseUrl());
afterAll(close);

beforeEach(async () => {
  target = await mkdtemp(join(tmpdir(), "habitat-analysis-"));
  llm.reset();
  llm.judgeSays("different");
  georef.reset();
  parameters = {
    h3Resolution: 8,
    neighborRingWeights: [],
    minWeightedData: 1,
    halfLifeMonths: 12,
    cutoffMonths: 24,
    bandScale: { kind: "cuts", cuts: [4, 6] },
    minDwellingsPerKm2: 10,
    neighborhoodRadiusMeters: 0,
  };
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  // Unless a test loads another census.
  await pipeline.loadCensus(SLUG, LIVED_IN_EVERYWHERE);
  await pipeline.loadSources([AIRE]);
});

const placedByNeighborhood = (at: Given["at"], type: CrimeType = "robo", on = TODAY): Given => ({ at, type, on, precision: "neighborhood" });
const analyze = (radiusMeters?: number) => pipeline.analyzeSecurityIndex(SLUG, { radiusMeters });

describe("analyze the security index", () => {
  it("starts with how many Incidents it measured, their period and the parameters used", async () => {
    await given([
      { at: DOWNTOWN, on: "2025-03-10" },
      { at: DOWNTOWN, on: "2026-05-02" },
      placedByNeighborhood(DOWNTOWN, "hurto", "2026-11-30"),
      // Exported, but past the cutoff below: it weighs nothing.
      { at: DOWNTOWN, on: "2025-01-15" },
    ]);
    parameters.cutoffMonths = 22;

    const report = await analyze();

    expect(Object.keys(report).slice(0, 5)).toEqual(["urbanArea", "generatedAt", "incidents", "parameters", "neighborhoodRadiusMeters"]);
    expect(report).toMatchObject({
      urbanArea: SLUG,
      generatedAt: NOW.toISOString(),
      incidents: { measured: 3, from: "2025-03-10", to: "2026-11-30", weighNothing: 1 },
      parameters,
      neighborhoodRadiusMeters: 800,
      taxonomyVersion: 1,
    });
    expect(securityAnalysisText(report)).toMatch(/^3 Incidents of gran-santa-fe, from 2025-03-10 to 2026-11-30/);
  });

  describe("the Incidents known only by neighborhood", () => {
    it("tells how many they are and which Cells gain or change a Band when they are spread", async () => {
      parameters.minWeightedData = 2;
      parameters.bandScale = { kind: "cuts", cuts: [5, 8] };
      const [a, b, c] = AT_CORNER as [string, string, string];
      await given([
        // 4, in the safest of three Bands: with 6.67 more, in the least safe.
        { at: a, type: "hurto" }, { at: a, type: "hurto" },
        // 5, in the middle one: also down to the least safe.
        { at: b, type: "robo" }, { at: b, type: "danos" },
        // 8, already in the least safe.
        { at: c, type: "robo" }, { at: c, type: "robo" },
        // Each adds a third of 10 to those three Cells.
        placedByNeighborhood(CORNER, "homicidio"), placedByNeighborhood(CORNER, "homicidio"),
        // Whole in one Cell with nothing else, which reaches the minimum: the nearest center around is at 753 m.
        placedByNeighborhood(FAR[0]!), placedByNeighborhood(FAR[0]!),
      ]);

      const { cells, neighborhood } = await analyze(700);

      expect(cells).toEqual({ total: 810, banded: 3 });
      expect(neighborhood).toMatchObject({
        incidents: 4,
        percent: 40,
        cellsGainingBand: 1,
        changes: { cells: 2, percent: 66.7, shifts: [{ bands: -2, cells: 1 }, { bands: -1, cells: 1 }] },
      });
      expect(neighborhood.note).toMatch(/approximation/);
    });

    it.each([
      ["a third of each reaches the minimum", 0.33, undefined, 3],
      ["a third of each does not reach it", 0.34, undefined, 0],
      ["with no center in the radius, it is whole in the Cell of its point", 1, 100, 1],
    ])("spreads each in equal parts among the Cells with their center in the radius: %s", async (_case, minimum, radius, gaining) => {
      await given([placedByNeighborhood(CORNER)]);
      parameters.minWeightedData = minimum;

      expect((await analyze(radius)).neighborhood).toMatchObject({ incidents: 1, percent: 100, cellsGainingBand: gaining });
    });

    it("a non-residential Cell has no Band to begin with and gains none when they are spread", async () => {
      await pipeline.loadCensus(SLUG, livedInOnly(FAR[0]!, FAR[1]!));
      // One Incident with its point and one known only by neighborhood, both in a Cell with people and in one without.
      await given([{ at: FAR[0]! }, { at: FAR[2]! }, placedByNeighborhood(FAR[1]!), placedByNeighborhood(FAR[3]!)]);

      const { cells, neighborhood } = await analyze(100);

      expect(cells).toEqual({ total: 810, banded: 1 });
      expect(neighborhood).toMatchObject({ incidents: 2, cellsGainingBand: 1 });
    });

    it("when they already count, tells what leaving them out would change", async () => {
      parameters.neighborhoodRadiusMeters = 700;
      const [a] = AT_CORNER as [string];
      // The first Cell has 4 of its own and a third of 10: only without it is it in a safer Band. The other two have nothing else.
      await given([{ at: a }, placedByNeighborhood(CORNER, "homicidio")]);
      parameters.minWeightedData = 0.33;

      const report = await analyze();

      expect(report).toMatchObject({ incidents: { measured: 2 }, cells: { banded: 3 }, neighborhoodRadiusMeters: 0 });
      expect(report.neighborhood).toMatchObject({ incidents: 1, percent: 50, cellsGainingBand: 0, cellsLosingBand: 2, changes: { cells: 1, shifts: [{ bands: 1, cells: 1 }] } });
      expect(securityAnalysisText(report)).toContain("Now spread over 700 m. If left out: 0 Cells gain a Band and 2 lose it.");
    });

    it("one spread adds the same in all as one that is not, its neighbors included", () => {
      const grid = gridDisk(DOWNTOWN, 5);
      const point = { latitude: CORNER_LATITUDE, longitude: CORNER_LONGITUDE };
      const added = (placedIn: { cell: string; share: number }[]) =>
        computeSecurityIndex({ cells: new Set(grid), nonResidential: new Set() }, [{ id: "x", severity: 4, occurredOn: TODAY, placedIn }], { ...parameters, neighborRingWeights: [0.5] }, NOW.toISOString())
          .flatMap(({ contributions }) => contributions)
          .reduce((sum, { contribution }) => sum + contribution, 0);

      for (const [radius, cells] of [[800, 3], [1500, 12], [100, 1]] as const) {
        const spread = spreadOver(grid, point, radius, 8);
        expect(spread).toHaveLength(cells);
        // 4 in its own Cell and 2 in each of its six neighbors.
        expect(added(spread)).toBeCloseTo(16, 4);
      }
      expect(added([{ cell: cellAt(point, 8), share: 1 }])).toBe(16);
    });
  });

  describe("the sensitivity to the severities", () => {
    it("moves each one from 2 to 9 by one, and all together, and orders the crime types by how much the map moves", async () => {
      await given([
        { at: FAR[0]!, type: "robo" },
        { at: FAR[1]!, type: "robo" },
        ...[1, 2, 3].map((): Given => ({ at: FAR[2]!, type: "hurto" })),
        { at: FAR[3]!, type: "robo_con_arma" },
        { at: FAR[4]!, type: "homicidio" },
        { at: FAR[5]!, type: "danos" },
      ]);

      const { cells, sensitivity } = await analyze();

      const none = { cells: 0, percent: 0, shifts: [] };
      expect(cells.banded).toBe(6);
      expect(sensitivity.byCrimeType.slice(0, 3)).toEqual([
        { crimeType: "robo", severity: 4, incidents: 2, up: none, down: { cells: 2, percent: 33.3, shifts: [{ bands: 1, cells: 2 }] } },
        // Three thefts: 6 falls to 3, from the least safe Band to the safest.
        { crimeType: "hurto", severity: 2, incidents: 3, up: none, down: { cells: 1, percent: 16.7, shifts: [{ bands: 2, cells: 1 }] } },
        { crimeType: "robo_con_arma", severity: 6, incidents: 1, up: none, down: { cells: 1, percent: 16.7, shifts: [{ bands: 1, cells: 1 }] } },
      ]);
      expect(sensitivity.allTogether).toEqual({ up: none, down: { cells: 4, percent: 66.7, shifts: [{ bands: 1, cells: 3 }, { bands: 2, cells: 1 }] } });
      const types = sensitivity.byCrimeType.map(({ crimeType }) => crimeType);
      expect(types).toHaveLength(17);
      for (const fixed of ["homicidio", "danos", "otro"]) expect(types).not.toContain(fixed);
    });

    it("a severity one higher makes Cells less safe", async () => {
      await given([{ at: FAR[0]!, type: "lesiones" }, { at: FAR[1]!, type: "usurpacion" }]);

      const { sensitivity } = await analyze();

      const oneDown = { cells: 1, percent: 50, shifts: [{ bands: -1, cells: 1 }] };
      expect(sensitivity.byCrimeType.find((t) => t.crimeType === "lesiones")!.up).toEqual(oneDown);
      expect(sensitivity.byCrimeType.find((t) => t.crimeType === "usurpacion")!.up).toEqual(oneDown);
      expect(sensitivity.allTogether.up).toEqual({ cells: 2, percent: 100, shifts: [{ bands: -1, cells: 2 }] });
    });
  });

  it("measures the same Cells and Bands that the export writes", async () => {
    await given([{ at: DOWNTOWN }, { at: DOWNTOWN }, { at: FAR[0]!, type: "homicidio" }, placedByNeighborhood(CORNER)]);
    parameters.neighborRingWeights = [0.5];

    const { cells } = await analyze();
    const { securityLayer } = await pipeline.exportIncidentsAndLayer(SLUG);

    expect(cells).toEqual({ total: securityLayer.cells.length, banded: securityLayer.cells.filter(({ status }) => status === "banded").length });
  });

  it("leaves the database and the exported files as they were", async () => {
    await given([{ at: DOWNTOWN }, { at: DOWNTOWN, type: "homicidio" }, placedByNeighborhood(CORNER)]);
    await pipeline.exportIncidentsAndLayer(SLUG);
    const everything = async () => {
      const tables = await db.execute<{ name: string }>(
        sql`SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND tablename <> 'spatial_ref_sys' ORDER BY 1`,
      );
      const stored: Record<string, unknown> = {};
      // What pg-boss writes about itself is no work of the analysis.
      for (const { name } of tables.filter((t) => !t.name.startsWith("pgboss."))) {
        stored[name] = (await db.execute(sql.raw(`SELECT to_jsonb(t) AS row FROM ${name} t ORDER BY to_jsonb(t)::text`))).map(({ row }) => row);
      }
      const files = (await readdir(target, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
      return { stored, files: await Promise.all(files.map(async (f) => [f.name, await readFile(join(f.parentPath, f.name), "utf8")])) };
    };
    const before = await everything();
    expect(before.files).toHaveLength(2);
    expect(Object.values(before.stored).flat().length).toBeGreaterThan(5);

    await analyze();

    expect(await everything()).toEqual(before);
  });

  it("with no Incidents it ends well and says so", async () => {
    const report = await analyze();

    const none = { cells: 0, percent: null, shifts: [] };
    expect(report).toMatchObject({
      incidents: { measured: 0, from: null, to: null, weighNothing: 0 },
      cells: { total: 810, banded: 0 },
      neighborhood: { incidents: 0, percent: null, cellsGainingBand: 0, changes: none },
      sensitivity: { allTogether: { up: none, down: none } },
    });
    expect(await readdir(target)).toEqual([]);
    const text = securityAnalysisText(report);
    expect(text).toMatch(/There are no Incidents to measure/);
    expect(text).not.toMatch(/NaN|null|undefined/);
  });

  it("with too few Incidents for any Cell to have a Band it says so", async () => {
    await given([{ at: DOWNTOWN }]);
    parameters.minWeightedData = 2;

    const text = securityAnalysisText(await analyze());

    expect(text).toMatch(/No Cell has a Band/);
    expect(text).not.toMatch(/NaN|null|undefined/);
  });

  it("refuses the parameters that the export refuses", async () => {
    parameters.cutoffMonths = 25;

    await expect(analyze()).rejects.toThrow(InvalidLayerParameters);
  });

  it("reads the radius and the file from the command line", () => {
    expect(analysisRequestFrom([])).toEqual({});
    expect(analysisRequestFrom(["--radius", "500", "--out", "report.json"])).toEqual({ radiusMeters: 500, out: "report.json" });
  });

  it.each([["--radius", "0"], ["--radius", "far"], ["--radius"], ["--out", ""], ["800"], ["--meters", "3"]])("refuses the arguments %s %s", (...args) => {
    expect(() => analysisRequestFrom(args.filter((arg) => arg !== undefined))).toThrow(UsageError);
  });
});
