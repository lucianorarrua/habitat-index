import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect, sql } from "@habitat/db";
import { latLngToCell } from "h3-js";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { type Census, GRAN_SANTA_FE, GRAN_SANTA_FE_CENSUS } from "../src/urban-areas/index.ts";
import { testDatabaseUrl } from "./env.ts";
import { usePipeline } from "./harness.ts";
import { livedInOnly } from "./scenario.ts";

let target: string;
const pipeline = usePipeline({ exportDirectory: () => target });
beforeEach(async () => {
  target = await mkdtemp(join(tmpdir(), "habitat-census-"));
});

const { h3Resolution } = GRAN_SANTA_FE.securityIndex;
/** Two Cells inside the urban area. */
const [DOWNTOWN, ISLAND] = [latLngToCell(-31.6347, -60.7012, h3Resolution), latLngToCell(-31.65, -60.67, h3Resolution)] as const;

/** What the exported Layer owes to the census that is loaded: whom it credits, and the Cells where somebody lives. */
async function exported() {
  const { sources, cells } = (await pipeline.exportIncidentsAndLayer("gran-santa-fe")).securityLayer;
  return { versions: sources.map(({ version }) => version), livedIn: [DOWNTOWN, ISLAND].filter((h3) => cells.find((cell) => cell.h3 === h3)!.status !== "non_residential") };
}

describe("load an urban area's census tracts", () => {
  const first = livedInOnly(DOWNTOWN);
  const second: Census = { source: { ...first.source, version: "2.0.0", sha256: "b".repeat(64) }, tracts: livedInOnly(ISLAND).tracts };

  it("loading again replaces the tracts and the source", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    await pipeline.loadCensus("gran-santa-fe", first);
    expect(await exported()).toEqual({ versions: ["1.3.1"], livedIn: [DOWNTOWN] });

    await pipeline.loadCensus("gran-santa-fe", second);
    expect(await exported()).toEqual({ versions: ["2.0.0"], livedIn: [ISLAND] });
  });

  it("keeps the tracts when the urban area is loaded again", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadCensus("gran-santa-fe", first);

    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    expect(await exported()).toEqual({ versions: ["1.3.1"], livedIn: [DOWNTOWN] });
  });
});

describe("Gran Santa Fe's 2022 census tracts", () => {
  const { db, close } = connect(testDatabaseUrl());
  afterAll(close);

  // The expected figures come from issue #43, measured on the dataset apart from this code.
  it("are the 677 that touch the urban area, 661 of them mostly inside with 192,429 dwellings", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadCensus("gran-santa-fe", GRAN_SANTA_FE_CENSUS);
    await pipeline.loadCensus("gran-santa-fe", GRAN_SANTA_FE_CENSUS);

    const [figures] = await db.execute(sql`
      WITH tract AS (
        SELECT t.dwellings, ST_IsValid(t.boundary) AS valid, ST_Intersects(t.boundary, u.polygon) AS touches,
          ST_Area(ST_Intersection(t.boundary, u.polygon)::geography) > 0.5 * ST_Area(t.boundary::geography) AS mostly_inside
        FROM census_tract t JOIN urban_area u ON u.slug = t.urban_area_slug
      )
      SELECT count(*)::int AS tracts,
        count(*) FILTER (WHERE touches)::int AS touching,
        count(*) FILTER (WHERE valid)::int AS valid,
        count(*) FILTER (WHERE mostly_inside)::int AS mostly_inside,
        sum(dwellings) FILTER (WHERE mostly_inside)::int AS dwellings
      FROM tract`);

    expect(figures).toEqual({ tracts: 677, touching: 677, valid: 677, mostly_inside: 661, dwellings: 192_429 });
  });
});
