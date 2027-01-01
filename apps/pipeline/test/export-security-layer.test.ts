import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect, sql } from "@habitat/db";
import { type CrimeType, incidentExportSchema, type SecurityIndexParameters, securityLayerExportSchema } from "@habitat/shared";
import { cellToBoundary, cellToLatLng, cellToVertexes, getResolution, gridDistance, gridDisk, gridRing, latLngToCell, vertexToLatLng } from "h3-js";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CensusNotLoaded, InvalidLayerParameters } from "../src/layers/index.ts";
import { type Census, type CensusTract, GRAN_SANTA_FE, GRAN_SANTA_FE_CENSUS } from "../src/urban-areas/index.ts";
import { testDatabaseUrl } from "./env.ts";
import { fakeGeocoder } from "./fake-geocoder.ts";
import { fakeHttp, page, rss } from "./fake-http.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { AIRE, givenIncidents, LIVED_IN_EVERYWHERE, livedInOnly } from "./scenario.ts";

const NOW = new Date("2026-12-24T15:00:00.000Z");
const TODAY = "2026-12-24";

/** A Cell in downtown Santa Fe, whose surroundings are all inside the urban area. */
const DOWNTOWN = latLngToCell(-31.633, -60.7, 8);
const [NEIGHBOR] = gridRing(DOWNTOWN, 1) as [string];

/** A tract that is a rectangle, [west, south, east, north]. */
const tract = (code: string, [west, south, east, north]: [number, number, number, number], dwellings: number): CensusTract => ({
  code,
  dwellings,
  geometry: { type: "MultiPolygon", coordinates: [[[[west, south], [east, south], [east, north], [west, north], [west, south]]]] },
});
const census = (...tracts: CensusTract[]): Census => ({ ...LIVED_IN_EVERYWHERE, tracts });

let target: string;
let parameters: SecurityIndexParameters;
const llm = fakeLlm();
const georef = fakeGeocoder();
const http = fakeHttp();
const pipeline = usePipeline({
  exportDirectory: () => target,
  llm: llm.stages,
  http: http.client,
  geocoders: [georef.geocoder],
  now: () => NOW,
  urbanArea: {
    ...GRAN_SANTA_FE,
    // Read on every export, so each test sets its own.
    get securityIndex() {
      return parameters;
    },
  },
});
const given = givenIncidents(pipeline, { llm, georef, today: TODAY });
const { db, close } = connect(testDatabaseUrl());
afterAll(close);
/** Leaves the urban area as one loaded before its census was. */
const dropCensus = () => db.execute(sql`TRUNCATE census_tract, census_source`);

beforeEach(async () => {
  target = await mkdtemp(join(tmpdir(), "habitat-layer-"));
  llm.reset();
  llm.judgeSays("different");
  georef.reset();
  http.reset();
  // Fixed here rather than read from the configuration, so that changing it breaks no worked example.
  parameters = {
    h3Resolution: 8,
    neighborRingWeights: [0.5],
    minWeightedData: 2,
    halfLifeMonths: 12,
    cutoffMonths: 24,
    bandScale: { kind: "quantiles", count: 5 },
    minDwellingsPerKm2: 10,
    neighborhoodRadiusMeters: 0,
  };
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  // Unless a test loads another census.
  await pipeline.loadCensus("gran-santa-fe", LIVED_IN_EVERYWHERE);
  await pipeline.loadSources([AIRE]);
});

const times = <T>(count: number, item: T): T[] => Array.from({ length: count }, () => item);

const read = async (name: string) => JSON.parse(await readFile(join(target, "gran-santa-fe", name), "utf8"));

async function exportLayer() {
  await pipeline.exportIncidentsAndLayer("gran-santa-fe");
  const layer = securityLayerExportSchema.parse(await read("security-layer.json"));
  const cells = new Map(layer.cells.map((cell) => [cell.h3, cell]));
  return { layer, cells, cell: (h3: string) => cells.get(h3)! };
}

describe("export the security Layer", () => {
  it("adds up severity × age weight × ring weight in each Incident's Cell and its neighbors", async () => {
    // A robbery (4) today and a homicide (10) a year ago, which weighs half.
    await given([{ at: DOWNTOWN }, { at: DOWNTOWN, type: "homicidio", on: "2025-12-24" }]);
    parameters.minWeightedData = 0.5;

    const { cells, cell } = await exportLayer();

    expect(cell(DOWNTOWN)).toMatchObject({ status: "banded", weightedSum: 9, incidentCount: 2 });
    expect(cell(DOWNTOWN).topIncidents.map((i) => i.contribution)).toEqual([5, 4]);
    for (const neighbor of gridRing(DOWNTOWN, 1)) expect(cell(neighbor)).toMatchObject({ weightedSum: 4.5, incidentCount: 2 });
    expect([...cells.values()].filter((c) => c.incidentCount > 0).map((c) => c.h3).sort()).toEqual(gridDisk(DOWNTOWN, 1).sort());
  });

  it("carries the area, the date and the parameters it was computed with, and credits the census", async () => {
    await given([{ at: DOWNTOWN }]);

    const { layer } = await exportLayer();

    expect(layer).toMatchObject({ version: 3, urbanArea: "gran-santa-fe", generatedAt: NOW.toISOString(), parameters });
    expect(layer.sources).toEqual([{ id: "census", name: "Census", attribution: "Whoever made it", version: "1.3.1" }]);
    expect((await read("incidents.json")).generatedAt).toBe(layer.generatedAt);
  });

  describe("which Cells it has", () => {
    it("covers the 810 Cells that the urban area touches at resolution 8, and with no Incidents none has a Band", async () => {
      const { layer } = await exportLayer();

      expect(layer.cells).toHaveLength(810);
      expect(new Set(layer.cells.map((c) => c.h3)).size).toBe(810);
      for (const cell of layer.cells) {
        expect(cell).toMatchObject({ status: "insufficient_data", band: null, weightedSum: null, incidentCount: 0, topIncidents: [] });
      }
    });

    it("an Incident right at the edge falls in a Cell of the Layer, even when the center of that Cell is outside", async () => {
      const edge: [number, number] = [-60.756688, -31.705018];
      const cellAtEdge = "88b24d3583fffff";
      const [latitude, longitude] = cellToLatLng(cellAtEdge);
      expect(await pipeline.isWithinUrbanArea("gran-santa-fe", { longitude: edge[0], latitude: edge[1] })).toBe(true);
      expect(await pipeline.isWithinUrbanArea("gran-santa-fe", { longitude, latitude })).toBe(false);
      await given([{ at: edge }]);

      const { cell } = await exportLayer();

      expect(cell(cellAtEdge)).toMatchObject({ incidentCount: 1 });
    });
  });

  describe("which Incidents count", () => {
    it("with no radius, leaves out those known only by neighborhood, though they are exported, and always the pending and dismissed ones", async () => {
      await given([
        { at: DOWNTOWN, precision: "address" },
        { at: DOWNTOWN, precision: "intersection", type: "hurto" },
        { at: DOWNTOWN, precision: "street", type: "amenazas" },
        { at: DOWNTOWN, precision: "neighborhood", type: "homicidio" },
        { at: DOWNTOWN, unconfirmedCause: true, type: "homicidio" },
        { at: DOWNTOWN, type: "otro" },
        { at: DOWNTOWN, ruledOut: true, type: "homicidio" },
      ]);

      const { cell } = await exportLayer();

      expect((await read("incidents.json")).incidents).toHaveLength(4);
      // 4 + 2 + 2.
      expect(cell(DOWNTOWN)).toMatchObject({ incidentCount: 3, weightedSum: 8 });
    });

    it("with a radius, spreads those known only by neighborhood over the Cells around, without saying that they are in any", async () => {
      // A corner of the downtown Cell: the nearest centers, about 500 m away, are those of the three Cells that share it.
      const corner = cellToVertexes(DOWNTOWN)[0]!;
      const [latitude, longitude] = vertexToLatLng(corner);
      const around = gridDisk(DOWNTOWN, 1).filter((h3) => cellToVertexes(h3).includes(corner));
      await given([{ at: [longitude, latitude], precision: "neighborhood", type: "robo_con_arma" }, { at: DOWNTOWN }]);
      parameters.neighborhoodRadiusMeters = 700;
      parameters.neighborRingWeights = [];
      parameters.minWeightedData = 0.33;

      const { cells, cell } = await exportLayer();

      expect(around).toHaveLength(3);
      expect([...cells.values()].filter((c) => c.incidentCount > 0).map((c) => c.h3).sort()).toEqual(around.sort());
      for (const h3 of around.filter((h3) => h3 !== DOWNTOWN)) expect(cell(h3)).toMatchObject({ weightedSum: 2, incidentCount: 1, ownIncidentCount: 0 });
      expect(cell(DOWNTOWN)).toMatchObject({ weightedSum: 6, incidentCount: 2, ownIncidentCount: 1 });
    });

    it("leaves out those at any point of their street though the note says where, not those whose note only names the street", async () => {
      await given([
        { at: DOWNTOWN, precision: "street", notePrecision: "address", type: "homicidio" },
        { at: DOWNTOWN, precision: "street", notePrecision: "intersection", type: "homicidio" },
        { at: DOWNTOWN, precision: "street" },
        { at: DOWNTOWN, precision: "address", notePrecision: "intersection" },
      ]);

      const { cell } = await exportLayer();

      const { incidents } = await read("incidents.json");
      expect(incidents.filter((i: { isAnywhereOnStreet: boolean }) => i.isAnywhereOnStreet)).toHaveLength(2);
      expect(incidents).toHaveLength(4);
      expect(cell(DOWNTOWN)).toMatchObject({ incidentCount: 2, weightedSum: 8 });
    });

    it("leaves out one of the type otro that a reviewer confirmed: it has no severity", async () => {
      const [other] = await given([{ at: DOWNTOWN, type: "otro" }]);
      await pipeline.resolveIncident(other!.id, { action: "confirm" });

      const { cell } = await exportLayer();

      expect((await read("incidents.json")).incidents).toHaveLength(1);
      expect(cell(DOWNTOWN).incidentCount).toBe(0);
    });

    it("every Incident it names is in the Incidents export of the same run", async () => {
      await given([
        { at: DOWNTOWN },
        { at: NEIGHBOR, type: "homicidio", on: "2025-06-01" },
        { at: DOWNTOWN, type: "homicidio", on: "2024-10-01" },
      ]);

      const { layer } = await exportLayer();

      const exported = incidentExportSchema.parse(await read("incidents.json")).incidents.map((i) => i.id);
      const named = new Set(layer.cells.flatMap((c) => c.topIncidents.map((i) => i.id)));
      expect(exported).toHaveLength(2);
      expect([...named].sort()).toEqual([...exported].sort());
    });
  });

  describe("how many of the Incidents are in the Cell itself", () => {
    it("counts them apart from its neighbors', with a Band or without", async () => {
      await given([...times(2, { at: DOWNTOWN }), { at: NEIGHBOR }]);

      const { cell } = await exportLayer();

      expect(cell(DOWNTOWN)).toMatchObject({ status: "banded", incidentCount: 3, ownIncidentCount: 2 });
      // Its own one and half of each of the two beside it.
      expect(cell(NEIGHBOR)).toMatchObject({ status: "banded", incidentCount: 3, ownIncidentCount: 1 });
      const opposite = gridRing(DOWNTOWN, 1).find((h3) => gridDistance(h3, NEIGHBOR) === 2)!;
      expect(cell(opposite)).toMatchObject({ status: "insufficient_data", incidentCount: 2, ownIncidentCount: 0 });
    });

    it("counts more than the ones it lists", async () => {
      await given(times(7, { at: DOWNTOWN }));

      const { cell } = await exportLayer();

      expect(cell(DOWNTOWN).topIncidents).toHaveLength(5);
      expect(cell(DOWNTOWN).ownIncidentCount).toBe(7);
    });

    it("leaves out those that do not count for the index: known only by neighborhood, or past the cutoff", async () => {
      await given([{ at: DOWNTOWN, precision: "neighborhood" }, { at: DOWNTOWN, on: "2026-06-23" }, { at: DOWNTOWN }]);
      parameters.cutoffMonths = 6;

      const { cell } = await exportLayer();

      expect((await read("incidents.json")).incidents).toHaveLength(3);
      expect(cell(DOWNTOWN)).toMatchObject({ status: "insufficient_data", incidentCount: 1, ownIncidentCount: 1 });
    });
  });

  describe("age weight", () => {
    it.each([
      ["today", TODAY, 1],
      ["six months ago", "2026-06-24", 0.707107],
      ["a year ago, one half-life", "2025-12-24", 0.5],
      ["two years ago, the last day that counts", "2024-12-24", 0.25],
    ])("an Incident of %s weighs its part of the severity", async (_when, on, weight) => {
      await given([{ at: DOWNTOWN, type: "homicidio", on }]);
      parameters.minWeightedData = 0.1;

      const { cell } = await exportLayer();

      expect(cell(DOWNTOWN).weightedSum).toBeCloseTo(10 * weight, 4);
    });

    it("counts nothing past the cutoff the urban area configures, though the Incident is still exported", async () => {
      await given([{ at: DOWNTOWN, on: "2026-06-24" }, { at: DOWNTOWN, on: "2026-06-23" }]);
      parameters.cutoffMonths = 6;
      parameters.halfLifeMonths = 3;
      parameters.minWeightedData = 0.1;

      const { cell } = await exportLayer();

      expect((await read("incidents.json")).incidents).toHaveLength(2);
      // Two half-lives: a quarter of 4.
      expect(cell(DOWNTOWN)).toMatchObject({ incidentCount: 1, weightedSum: 1 });
    });

    it("refuses a cutoff longer than the Incidents export covers, saying so, and writes no Layer", async () => {
      parameters.cutoffMonths = 25;

      const failure = pipeline.exportIncidentsAndLayer("gran-santa-fe");

      await expect(failure).rejects.toThrow(InvalidLayerParameters);
      await expect(failure).rejects.toThrow(/cutoffMonths: the cutoff cannot be longer than the 24 months/);
      // The Incidents are up to date all the same.
      expect(await readdir(join(target, "gran-santa-fe"))).toEqual(["incidents.json"]);
    });
  });

  describe("an Incident whose contribution rounds to nothing", () => {
    it("neither counts nor is listed in its Cell, and the others still do", async () => {
      // Twenty-four half-lives: a robbery is left at 4 / 2^24, too little for the six decimals that are kept.
      await given([{ at: DOWNTOWN, on: "2024-12-24" }, { at: NEIGHBOR, on: "2024-12-24" }, { at: DOWNTOWN }]);
      parameters.neighborRingWeights = [];
      parameters.halfLifeMonths = 1;
      parameters.minWeightedData = 1;

      const { cell } = await exportLayer();

      expect(cell(DOWNTOWN)).toMatchObject({ status: "banded", weightedSum: 4, incidentCount: 1, topIncidents: [{ contribution: 4 }] });
      expect(cell(NEIGHBOR)).toMatchObject({ status: "insufficient_data", incidentCount: 0, topIncidents: [] });
    });
  });

  describe("neighbors", () => {
    it("each ring weighs what the urban area configures", async () => {
      await given([{ at: DOWNTOWN, type: "homicidio" }]);
      parameters.neighborRingWeights = [0.6, 0.2];
      parameters.minWeightedData = 0.2;

      const { cells, cell } = await exportLayer();

      expect(cell(DOWNTOWN).weightedSum).toBe(10);
      expect(new Set(gridRing(DOWNTOWN, 1).map((h3) => cell(h3).weightedSum))).toEqual(new Set([6]));
      expect(new Set(gridRing(DOWNTOWN, 2).map((h3) => cell(h3).weightedSum))).toEqual(new Set([2]));
      expect([...cells.values()].filter((c) => c.incidentCount > 0)).toHaveLength(1 + 6 + 12);
    });

    it("with no ring configured, an Incident counts only in its own Cell", async () => {
      await given(times(2, { at: DOWNTOWN }));
      parameters.neighborRingWeights = [];

      const { cells } = await exportLayer();

      expect([...cells.values()].filter((c) => c.incidentCount > 0).map((c) => c.h3)).toEqual([DOWNTOWN]);
    });
  });

  describe("minimum of data", () => {
    it("counts the weighted data without the severity: two robberies today reach it, a homicide alone does not", async () => {
      const far = gridRing(DOWNTOWN, 3)[0]!;
      await given([{ at: far, type: "homicidio" }, ...times(2, { at: DOWNTOWN })]);

      const { cell } = await exportLayer();

      expect(cell(DOWNTOWN)).toMatchObject({ status: "banded", weightedSum: 8 });
      expect(cell(far)).toMatchObject({ status: "insufficient_data", band: null, weightedSum: null, incidentCount: 1, topIncidents: [{ contribution: 10 }] });
      // The robberies weigh half here: 1 of the 2 it takes.
      expect(cell(NEIGHBOR)).toMatchObject({ status: "insufficient_data", incidentCount: 2 });
    });

    it("a Cell that adds up to exactly the minimum has a Band, whatever the decimals of its parts", async () => {
      await given(times(10, { at: DOWNTOWN }));
      parameters.neighborRingWeights = [0.1];
      parameters.minWeightedData = 1;

      const { cell } = await exportLayer();

      expect(cell(NEIGHBOR)).toMatchObject({ status: "banded", weightedSum: 4 });
    });
  });

  describe("Bands", () => {
    const block = gridDisk(DOWNTOWN, 1);

    /** One Incident of each type, in a Cell of its own, and the Band and sum each Cell got. */
    async function bandsWith(types: CrimeType[]) {
      parameters.neighborRingWeights = [];
      parameters.minWeightedData = 1;
      await given(types.map((type, i) => ({ at: block[i]!, type })));
      const { cell } = await exportLayer();
      return types.map((_, i) => [cell(block[i]!).weightedSum, cell(block[i]!).band]);
    }

    it("are quintiles of the weighted sum, 5 the safest and 1 the least safe, over the Cells that have one", async () => {
      expect(await bandsWith(["homicidio", "danos", "robo", "hurto", "robo_con_arma"])).toEqual([[10, 1], [1, 5], [4, 3], [2, 4], [6, 2]]);
    });

    it("two Cells with the same sum share a Band, even if that leaves some empty", async () => {
      expect(await bandsWith(["robo", "robo", "robo", "robo", "homicidio"])).toEqual([[4, 3], [4, 3], [4, 3], [4, 3], [10, 1]]);
    });

    it("can be another number of quantiles", async () => {
      parameters.bandScale = { kind: "quantiles", count: 2 };

      expect(await bandsWith(["homicidio", "danos", "robo", "robo_con_arma"])).toEqual([[10, 1], [1, 2], [4, 2], [6, 1]]);
    });

    it("can take a share of the Cells each, from the least safe on", async () => {
      parameters.bandScale = { kind: "shares", shares: [20, 40, 40] };

      expect(await bandsWith(["homicidio", "danos", "robo", "hurto", "robo_con_arma"])).toEqual([[10, 1], [1, 3], [4, 2], [2, 3], [6, 2]]);
    });

    it("two Cells with the same sum share a Band also with shares", async () => {
      parameters.bandScale = { kind: "shares", shares: [20, 30, 50] };

      // The middle of the four is at 40 % from the lowest sum: in the half of band 3.
      expect(await bandsWith(["robo", "robo", "robo", "robo", "homicidio"])).toEqual([[4, 3], [4, 3], [4, 3], [4, 3], [10, 1]]);
    });

    it("refuses shares that do not add up to 100", async () => {
      parameters.bandScale = { kind: "shares", shares: [10, 15, 25] };

      await expect(pipeline.exportIncidentsAndLayer("gran-santa-fe")).rejects.toThrow(/bandScale\.shares: the shares must add up to 100/);
    });

    it("can be fixed cuts of the weighted sum, a sum equal to a cut falling on its less safe side", async () => {
      parameters.bandScale = { kind: "cuts", cuts: [2, 6] };

      expect(await bandsWith(["homicidio", "danos", "robo", "hurto", "robo_con_arma"])).toEqual([[10, 1], [1, 3], [4, 2], [2, 2], [6, 1]]);
    });

    it.each<[string, SecurityIndexParameters["bandScale"], RegExp]>([
      ["quantiles", { kind: "quantiles", count: 6 }, /bandScale\.count: there cannot be more than 5 Bands/],
      ["shares", { kind: "shares", shares: [10, 10, 20, 20, 20, 20] }, /bandScale\.shares: there cannot be more than 5 Bands/],
      ["cuts", { kind: "cuts", cuts: [1, 2, 3, 4, 5] }, /bandScale\.cuts: there cannot be more than 5 Bands/],
    ])("are 5 at the most: a scale of %s that makes 6 is refused, saying so, and no Layer is written", async (_kind, bandScale, message) => {
      parameters.bandScale = bandScale;

      const failure = pipeline.exportIncidentsAndLayer("gran-santa-fe");

      await expect(failure).rejects.toThrow(InvalidLayerParameters);
      await expect(failure).rejects.toThrow(message);
      expect(await readdir(join(target, "gran-santa-fe"))).toEqual(["incidents.json"]);
    });

    it.each<[string, SecurityIndexParameters["bandScale"]]>([
      ["quantiles", { kind: "quantiles", count: 5 }],
      ["cuts", { kind: "cuts", cuts: [1, 2, 3, 4] }],
    ])("can be 5 with %s", async (_kind, bandScale) => {
      parameters.bandScale = bandScale;

      expect((await exportLayer()).layer.parameters.bandScale).toEqual(bandScale);
    });
  });

  describe("Zones", () => {
    /** Exports with two Bands: 1, the least safe, in the Cells of `worst`; 2 in those of `best`. Any other has no data. */
    async function zonesWith({ worst = [], best = [] }: { worst?: string[]; best?: string[] }) {
      parameters.neighborRingWeights = [];
      parameters.minWeightedData = 1;
      parameters.bandScale = { kind: "cuts", cuts: [3] };
      await given([...worst.map((at) => ({ at, type: "homicidio" as const })), ...best.map((at) => ({ at, type: "danos" as const }))]);
      const { layer } = await exportLayer();
      return { zones: layer.zones, groups: layer.zones.map(({ band, cells }) => ({ band, cells: [...cells].sort() })) };
    }
    const RING = gridRing(DOWNTOWN, 1);
    /** Two Cells away from each other, with none in common around them. */
    const APART = [gridRing(DOWNTOWN, 3)[0]!, gridRing(DOWNTOWN, 3)[9]!] as const;
    const pairAt = (cell: string) => [cell, gridRing(cell, 1)[0]!].sort();

    it("are the groups of Cells of a Band that share a side: two that do not touch are two Zones", async () => {
      const [one, other] = [pairAt(APART[0]), pairAt(APART[1])];

      const { groups } = await zonesWith({ worst: [...one, ...other] });

      expect(groups).toHaveLength(2);
      expect(groups).toEqual(expect.arrayContaining([{ band: 1, cells: one }, { band: 1, cells: other }]));
    });

    it("neighbors of different Bands are in different Zones", async () => {
      const { groups } = await zonesWith({ worst: [DOWNTOWN], best: [NEIGHBOR] });

      expect(groups).toHaveLength(2);
      expect(groups).toEqual(expect.arrayContaining([{ band: 1, cells: [DOWNTOWN] }, { band: 2, cells: [NEIGHBOR] }]));
    });

    it("a Cell alone is a Zone, whose outline is its own hexagon", async () => {
      const { zones } = await zonesWith({ worst: [DOWNTOWN] });

      expect(zones).toHaveLength(1);
      const [ring, ...holes] = zones[0]!.outline;
      expect(holes).toEqual([]);
      expect(ring).toHaveLength(7);
      expect(ring![0]).toEqual(ring![6]);
      const corners = (points: number[][]) => points.map(([longitude, latitude]) => `${longitude!.toFixed(6)},${latitude!.toFixed(6)}`).sort();
      expect(corners(ring!.slice(1))).toEqual(corners(cellToBoundary(DOWNTOWN, true).slice(1)));
    });

    it("a Zone around another Band has a hole, and the Zone that fills it is its own", async () => {
      const { zones, groups } = await zonesWith({ worst: RING, best: [DOWNTOWN] });

      expect(groups).toHaveLength(2);
      expect(groups).toEqual(expect.arrayContaining([{ band: 1, cells: [...RING].sort() }, { band: 2, cells: [DOWNTOWN] }]));
      // Six hexagons in a ring have 18 sides outside and 6 inside, and each ring repeats its first point.
      expect(zones.find((zone) => zone.band === 1)!.outline.map((ring) => ring.length)).toEqual([19, 7]);
      expect(zones.find((zone) => zone.band === 2)!.outline.map((ring) => ring.length)).toEqual([7]);
    });

    it("a Zone may go around Cells with no Band, which are in no Zone", async () => {
      const { zones, groups } = await zonesWith({ worst: RING });

      expect(groups).toEqual([{ band: 1, cells: [...RING].sort() }]);
      expect(zones[0]!.outline).toHaveLength(2);
    });

    it.each(["insufficient_data", "non_residential"] as const)("Cells with no Band (%s) set apart the ones at each side", async (status) => {
      // Two neighbors of DOWNTOWN that do not touch, with it in the middle.
      const left = RING[0]!;
      const right = RING.find((h3) => gridDistance(left, h3) === 2)!;
      const isLivedIn = status === "insufficient_data";
      if (!isLivedIn) await pipeline.loadCensus("gran-santa-fe", livedInOnly(left, right));

      const { groups } = await zonesWith({ worst: isLivedIn ? [left, right] : [left, DOWNTOWN, right] });

      expect((await exportLayer()).cell(DOWNTOWN).status).toBe(status);
      expect(groups).toHaveLength(2);
      expect(groups).toEqual(expect.arrayContaining([{ band: 1, cells: [left] }, { band: 1, cells: [right] }]));
    });

    it("every Cell with a Band is in exactly one Zone, and no other Cell is in any", async () => {
      await given([
        ...times(3, { at: DOWNTOWN, type: "homicidio" as const }),
        ...times(2, { at: gridRing(DOWNTOWN, 2)[0]!, type: "robo" as const }),
        ...times(4, { at: gridRing(DOWNTOWN, 4)[0]!, type: "hurto" as const }),
      ]);
      parameters.minWeightedData = 1;

      const { layer, cell } = await exportLayer();

      const inZones = layer.zones.flatMap((zone) => zone.cells);
      expect(inZones.length).toBeGreaterThan(14);
      expect([...inZones].sort()).toEqual(layer.cells.filter((c) => c.status === "banded").map((c) => c.h3).sort());
      for (const zone of layer.zones) expect(new Set(zone.cells.map((h3) => cell(h3).band))).toEqual(new Set([zone.band]));
    });

    it("with no Band anywhere there are none", async () => {
      expect((await exportLayer()).layer.zones).toEqual([]);
    });
  });

  describe("non-residential Cells", () => {
    // Every rectangle of 0.1° by 0.1° here measures 105.17 km², so 1,000 dwellings are 9.5 per km² and 1,100 are 10.5.
    const WEST: [number, number, number, number] = [-60.8, -31.7, -60.7, -31.6];
    const EAST: [number, number, number, number] = [-60.7, -31.7, -60.6, -31.6];

    it("are those under the threshold of dwellings per km², whatever Cells of other tracts have", async () => {
      const west = latLngToCell(-31.65, -60.73, 8);
      const east = latLngToCell(-31.65, -60.67, 8);
      await pipeline.loadCensus("gran-santa-fe", census(tract("west", WEST, 1000), tract("east", EAST, 1100)));

      const { cell } = await exportLayer();

      expect(cell(west).status).toBe("non_residential");
      expect(cell(east).status).toBe("insufficient_data");
    });

    it("are those that no tract with dwellings covers", async () => {
      await pipeline.loadCensus("gran-santa-fe", census(tract("west", WEST, 100_000)));

      const { cell } = await exportLayer();

      expect(cell(latLngToCell(-31.65, -60.73, 8)).status).toBe("insufficient_data");
      expect(cell(latLngToCell(-31.65, -60.67, 8)).status).toBe("non_residential");
    });

    it.each([
      ["15 and 0 per km² is not, with 7.5", 1578, 0, "non_residential"],
      ["15 and 7 per km² is, with 11", 1578, 736, "insufficient_data"],
    ])("a Cell shared in halves by two tracts has part of the dwellings of each: one of %s", async (_case, west, east, status) => {
      const [, center] = cellToLatLng(DOWNTOWN);
      await pipeline.loadCensus(
        "gran-santa-fe",
        census(tract("west", [center - 0.1, -31.7, center, -31.6], west), tract("east", [center, -31.7, center + 0.1, -31.6], east)),
      );

      const { cell } = await exportLayer();

      expect(cell(DOWNTOWN).status).toBe(status);
    });

    describe("a Cell cut by the edge of the urban area is judged by the quarter of it that is inside", () => {
      const cut = "88b24d3583fffff";
      /** The urban area is north of this latitude inside that Cell, and only there. */
      const edge = -31.7054;

      it("with 15 dwellings per km² in and out, it is residential", async () => {
        await pipeline.loadCensus("gran-santa-fe", census(tract("both", [-60.8, -31.75, -60.7, -31.65], 1578)));

        expect((await exportLayer()).cell(cut).status).toBe("insufficient_data");
      });

      it("with dwellings only in the part outside, it is non-residential", async () => {
        await pipeline.loadCensus("gran-santa-fe", census(tract("outside", [-60.8, edge - 0.1, -60.7, edge], 100_000)));

        expect((await exportLayer()).cell(cut).status).toBe("non_residential");
      });
    });

    it("has no Band, moves nobody else's and its Incidents count for its neighbors", async () => {
      const others = [latLngToCell(-31.633, -60.66, 8), latLngToCell(-31.65, -60.66, 8)] as const;
      // People live in these three Cells only: a neighbor of DOWNTOWN, and two far from it and from each other.
      await pipeline.loadCensus("gran-santa-fe", livedInOnly(NEIGHBOR, ...others));
      await given([
        ...times(4, { at: DOWNTOWN, type: "homicidio" as const }),
        ...times(2, { at: others[0], type: "hurto" as const }),
        ...times(2, { at: others[1], type: "robo" as const }),
      ]);
      parameters.bandScale = { kind: "quantiles", count: 3 };

      const { layer, cell } = await exportLayer();

      expect(cell(DOWNTOWN)).toMatchObject({ status: "non_residential", band: null, weightedSum: null, incidentCount: 4 });
      // Half of each homicide reaches the neighbor. With DOWNTOWN's 40 on the scale, its Band would be the 2.
      expect(cell(NEIGHBOR)).toMatchObject({ status: "banded", weightedSum: 20, band: 1 });
      expect(cell(others[1])).toMatchObject({ weightedSum: 8, band: 2 });
      expect(cell(others[0])).toMatchObject({ weightedSum: 4, band: 3 });
      expect(layer.cells.filter((c) => c.status === "banded")).toHaveLength(3);
    });

    it("the threshold is the one the urban area configures", async () => {
      await pipeline.loadCensus("gran-santa-fe", census(tract("west", WEST, 1000)));
      const west = latLngToCell(-31.65, -60.73, 8);

      parameters.minDwellingsPerKm2 = 9;
      expect((await exportLayer()).cell(west).status).toBe("insufficient_data");
      parameters.minDwellingsPerKm2 = 9.6;
      expect((await exportLayer()).cell(west).status).toBe("non_residential");
    });

    // The figure comes from issue #44, measured apart from this code: "around 480 of the 810".
    it("are around 480 of the 810 of Gran Santa Fe at resolution 8, with its census and its threshold", async () => {
      parameters = { ...GRAN_SANTA_FE.securityIndex, h3Resolution: 8 };
      await pipeline.loadCensus("gran-santa-fe", GRAN_SANTA_FE_CENSUS);

      const { layer, cell } = await exportLayer();

      const nonResidential = layer.cells.filter((c) => c.status === "non_residential");
      expect(layer.cells).toHaveLength(810);
      expect(nonResidential.length).toBeGreaterThan(470);
      expect(nonResidential.length).toBeLessThan(490);
      expect(cell(DOWNTOWN).status).toBe("insufficient_data");
    });

    it.each([
      ["the census was never loaded", undefined],
      ["the census has no tracts", census()],
    ])("when %s, the Layer fails saying to run seed, and the Incidents are written all the same", async (_case, loaded) => {
      if (loaded) await pipeline.loadCensus("gran-santa-fe", loaded);
      else await dropCensus();

      const failure = pipeline.exportIncidentsAndLayer("gran-santa-fe");

      await expect(failure).rejects.toThrow(CensusNotLoaded);
      await expect(failure).rejects.toThrow(/pipeline seed/);
      expect(await readdir(join(target, "gran-santa-fe"))).toEqual(["incidents.json"]);
    });
  });

  it("lists the 5 Incidents that contribute the most, from most to least, and counts them all in the sum", async () => {
    await given([
      { at: DOWNTOWN, type: "danos" },
      { at: DOWNTOWN, type: "homicidio" },
      { at: DOWNTOWN, type: "hurto" },
      { at: NEIGHBOR, type: "homicidio" },
      { at: DOWNTOWN, type: "robo" },
      { at: DOWNTOWN, type: "entradera", on: "2025-12-24" },
      { at: DOWNTOWN, type: "robo_vehiculo" },
    ]);

    const { cell } = await exportLayer();

    const { topIncidents, incidentCount, weightedSum } = cell(DOWNTOWN);
    expect(topIncidents.map((i) => i.contribution)).toEqual([10, 5, 4, 3.5, 3]);
    expect(incidentCount).toBe(7);
    // The two left out of the list add 2 and 1.
    expect(weightedSum).toBe(10 + 5 + 4 + 3.5 + 3 + 2 + 1);
  });

  it("the weighted sum of a Cell is the sum of what it says each Incident contributes", async () => {
    await given([
      { at: DOWNTOWN, on: "2026-11-03" },
      { at: DOWNTOWN, type: "homicidio", on: "2025-02-17" },
      { at: NEIGHBOR, type: "hurto", on: "2026-08-09" },
      { at: NEIGHBOR, type: "entradera", on: "2026-01-30" },
    ]);
    parameters.minWeightedData = 0.5;

    const { layer } = await exportLayer();

    const banded = layer.cells.filter((c) => c.status === "banded");
    expect(banded.length).toBeGreaterThan(7);
    for (const { weightedSum, topIncidents } of banded) {
      expect(topIncidents.reduce((sum, i) => sum + i.contribution, 0)).toBeCloseTo(weightedSum, 9);
    }
  });

  it("computes the Cells at the resolution the urban area configures", async () => {
    const small = latLngToCell(-31.633, -60.7, 9);
    await given(times(2, { at: small }));
    parameters.h3Resolution = 9;

    const { layer, cell } = await exportLayer();

    expect(new Set(layer.cells.map((c) => getResolution(c.h3)))).toEqual(new Set([9]));
    expect(cell(small)).toMatchObject({ status: "banded", weightedSum: 8 });
  });

  it("the worker exports the Incidents and the Layer once it has deduplicated", async () => {
    const at = cellToLatLng(DOWNTOWN);
    const url = "https://www.airedesantafe.com.ar/policiales/kiosco-n1";
    const feed = "https://www.airedesantafe.com.ar/rss.xml";
    http.serve(feed, rss([{ url, title: "Kiosco", publishedAt: "2026-12-24T12:00:00.000Z" }]));
    http.serve(url, page("Asaltaron un kiosco"));
    llm.script("kiosco", { incidents: [{ crimeType: "robo", locationText: "Moreno 3600" }] });
    georef.knows("Moreno 3600", [at[1], at[0]]);
    await pipeline.loadSources([{ ...AIRE, feeds: [{ kind: "rss", url: feed, schedule: "0 * * * *" }] }]);

    await pipeline.requestScan(feed);
    await pipeline.drainJobs();

    const [incident] = incidentExportSchema.parse(await read("incidents.json")).incidents;
    const layer = securityLayerExportSchema.parse(await read("security-layer.json"));
    expect(incident).toMatchObject({ crimeType: "robo" });
    expect(layer.cells.find((c) => c.h3 === DOWNTOWN)!.topIncidents).toEqual([{ id: incident!.id, contribution: 4 }]);
  });
});
