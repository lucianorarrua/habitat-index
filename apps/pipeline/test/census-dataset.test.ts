import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type CensusRow, downloadTracts, tractsTouching } from "../scripts/census-dataset.ts";
import type { MultiPolygon } from "../src/urban-areas/index.ts";

const VERSIONS_URL = "https://data.source.coop/nlebovits/censo-argentino/2022/versions.json";
const RADIOS_URL = "https://data.source.coop/nlebovits/censo-argentino/2022/radios.parquet";

/** A dataset whose current version, 1.3.1, publishes that sha256, with an older one listed after it. */
function dataset(file: string, publishedSha256: string) {
  const version = (name: string, sha256: string) => ({ version: name, assets: { "radios.parquet": { sha256 } } });
  const served = new Map([
    [VERSIONS_URL, JSON.stringify({ current_version: "1.3.1", versions: [version("1.3.1", publishedSha256), version("1.3.0", "0".repeat(64))] })],
    [RADIOS_URL, file],
  ]);
  return async (url: string) => {
    const body = served.get(url);
    if (body === undefined) throw new Error(`Unexpected download: ${url}`);
    return Buffer.from(body);
  };
}

describe("download the census tracts file", () => {
  it("returns the file with its version and sha256 when it is the published one", async () => {
    const sha256 = createHash("sha256").update("the parquet").digest("hex");

    const radios = await downloadTracts(dataset("the parquet", sha256));

    expect(radios).toEqual({ file: Buffer.from("the parquet"), version: "1.3.1", sha256 });
  });

  it("rejects a file whose sha256 is not the one its version publishes", async () => {
    await expect(downloadTracts(dataset("something else", "a".repeat(64)))).rejects.toThrow(/sha256.*1\.3\.1/);
  });
});

/** The ring of an axis-aligned rectangle. */
const rectangle = (west: number, south: number, east: number, north: number): [number, number][] => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south],
];

const row = (code: string, ring: [number, number][], dwellings: number | null = 5): CensusRow => ({
  COD_2022: code,
  VIV_TOT_P: dwellings,
  geometry: { type: "Polygon", coordinates: [ring] },
});

/** An L: the unit square without its northeast quarter. */
const polygon: MultiPolygon = {
  type: "MultiPolygon",
  coordinates: [[[[0, 0], [1, 0], [1, 0.5], [0.5, 0.5], [0.5, 1], [0, 1], [0, 0]]]],
};

describe("choose the tracts that touch the urban area", () => {
  it("keeps, sorted by code, the ones inside and the ones that cross its edge, whole", () => {
    const inside = rectangle(0.1, 0.1, 0.2, 0.2);
    const crossing = rectangle(0.9, 0.1, 3, 0.2);

    const tracts = tractsTouching([row("820000002", crossing, 7), row("820000001", inside, 0)], polygon);

    expect(tracts).toEqual([
      { code: "820000001", dwellings: 0, geometry: { type: "MultiPolygon", coordinates: [[inside]] } },
      { code: "820000002", dwellings: 7, geometry: { type: "MultiPolygon", coordinates: [[crossing]] } },
    ]);
  });

  it("leaves out the ones outside, also within the polygon's bounding box", () => {
    const outside = [row("820000001", rectangle(5, 5, 6, 6)), row("820000002", rectangle(0.7, 0.7, 0.8, 0.8))];

    expect(tractsTouching(outside, polygon)).toEqual([]);
  });

  it("fails on a tract with no dwelling count instead of taking it as empty", () => {
    expect(() => tractsTouching([row("820000001", rectangle(0.1, 0.1, 0.2, 0.2), null)], polygon)).toThrow(/820000001/);
  });
});
