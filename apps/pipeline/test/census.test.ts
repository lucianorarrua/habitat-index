import { connect, sql } from "@habitat/db";
import { afterAll, describe, expect, it } from "vitest";
import { type Census, GRAN_SANTA_FE, GRAN_SANTA_FE_CENSUS, type MultiPolygon } from "../src/urban-areas/index.ts";
import { testDatabaseUrl } from "./env.ts";
import { usePipeline } from "./harness.ts";

const pipeline = usePipeline();

/** A square of about 1 km, in downtown Santa Fe. */
const square: MultiPolygon = {
  type: "MultiPolygon",
  coordinates: [[[[-60.71, -31.64], [-60.7, -31.64], [-60.7, -31.63], [-60.71, -31.63], [-60.71, -31.64]]]],
};
const census: Census = {
  source: { name: "Census", attribution: "Whoever made it", version: "1.0.0", sha256: "a".repeat(64) },
  tracts: [
    { code: "820630101", dwellings: 0, geometry: square },
    { code: "820630102", dwellings: 300, geometry: square },
  ],
};

describe("load an urban area's census tracts", () => {
  it("stores each tract's boundary and dwellings, and the source", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    await pipeline.loadCensus("gran-santa-fe", census);

    expect(await pipeline.findCensus("gran-santa-fe")).toEqual(census);
  });

  it("loading again replaces the tracts and the source", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    const updated: Census = {
      source: { ...census.source, version: "2.0.0", sha256: "b".repeat(64) },
      tracts: [{ code: "820630102", dwellings: 310, geometry: square }],
    };

    await pipeline.loadCensus("gran-santa-fe", census);
    await pipeline.loadCensus("gran-santa-fe", updated);

    expect(await pipeline.findCensus("gran-santa-fe")).toEqual(updated);
  });

  it("keeps the tracts when the urban area is loaded again", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadCensus("gran-santa-fe", census);

    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    expect(await pipeline.findCensus("gran-santa-fe")).toEqual(census);
  });

  it("finds none for an urban area whose tracts are not loaded", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    expect(await pipeline.findCensus("gran-santa-fe")).toBeUndefined();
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
