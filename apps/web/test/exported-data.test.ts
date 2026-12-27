import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { EXPORT_SCHEMA_VERSION, URBAN_AREA_EXPORT_SCHEMA_VERSION } from "@habitat/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { checkData } from "../scripts/exported-data.ts";
import { DATA, HOUSING_COST_DATA } from "../scripts/site-files.ts";
import { housingLayerOf } from "./housing-fixture.ts";
import { layerOf } from "./layer-fixture.ts";

const generatedAt = "2026-12-24T16:18:24.347Z";
const [INCIDENTS, SECURITY, AREA] = DATA;

describe("the data that can be published", () => {
  let directory: string;
  const write = (file: string, content: unknown) => {
    mkdirSync(dirname(join(directory, file)), { recursive: true });
    writeFileSync(join(directory, file), JSON.stringify(content));
  };
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "habitat-data-"));
    write(INCIDENTS, { version: EXPORT_SCHEMA_VERSION, urbanArea: "gran-santa-fe", generatedAt, incidents: [] });
    write(SECURITY, layerOf([]));
    write(AREA, { version: URBAN_AREA_EXPORT_SCHEMA_VERSION, slug: "gran-santa-fe", name: "Gran Santa Fe", generatedAt, source: { name: "IGN", attribution: "IGN", version: "2026-12-07" } });
  });

  it("does not need the prices", () => {
    expect(checkData(directory)).toEqual(DATA.map((file) => ({ file, exportedOn: "2026-12-24" })));
  });

  it("includes the prices once they are exported from real listings", () => {
    write(HOUSING_COST_DATA, housingLayerOf([]));

    expect(checkData(directory)).toContainEqual({ file: HOUSING_COST_DATA, exportedOn: "2026-12-26" });
  });

  it("never includes prices made with made-up listings", () => {
    write(HOUSING_COST_DATA, housingLayerOf([], {}, { listingSource: "synthetic" }));

    expect(() => checkData(directory)).toThrow(/housing-cost-layer\.json cannot be published, so nothing was: it was made with made-up listings/);
  });

  it("refuses prices that the web could not read", () => {
    write(HOUSING_COST_DATA, { ...housingLayerOf([]), month: "2026-13" });

    expect(() => checkData(directory)).toThrow(/housing-cost-layer\.json cannot be published/);
  });

  it("needs every other file", () => {
    rmSync(join(directory, SECURITY));

    expect(() => checkData(directory)).toThrow(/missing.*\n {2}apps\/web\/public\/data\/gran-santa-fe\/security-layer\.json\n/);
  });
});
