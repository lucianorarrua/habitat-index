import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { EXPORT_SCHEMA_VERSION, URBAN_AREA_EXPORT_SCHEMA_VERSION } from "@habitat/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { checkData, exportedFileText } from "../scripts/exported-data.ts";
import { DATA, HOUSING_COST_DATA } from "../scripts/site-files.ts";
import { housingLayerOf } from "./housing-fixture.ts";
import { layerOf } from "./layer-fixture.ts";

const generatedAt = "2026-12-24T16:18:24.347Z";
const now = "2026-12-28T15:00:00.000Z";
const [INCIDENTS, SECURITY, AREA] = DATA;

describe("the data that can be published", () => {
  let directory: string;
  const write = (file: string, content: unknown) => {
    mkdirSync(dirname(join(directory, file)), { recursive: true });
    writeFileSync(join(directory, file), JSON.stringify(content));
  };
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "habitat-data-"));
    write(INCIDENTS, { version: EXPORT_SCHEMA_VERSION, urbanArea: "gran-santa-fe", generatedAt, scannedOn: "2026-12-24", incidents: [] });
    write(SECURITY, layerOf([]));
    write(AREA, { version: URBAN_AREA_EXPORT_SCHEMA_VERSION, slug: "gran-santa-fe", name: "Gran Santa Fe", generatedAt, source: { name: "IGN", attribution: "IGN", version: "2026-12-07" } });
  });

  it("does not need the prices", () => {
    expect(checkData(directory, now)).toEqual([
      { file: INCIDENTS, exportedOn: "2026-12-24", scannedOn: "2026-12-24" },
      { file: SECURITY, exportedOn: "2026-12-24" },
      { file: AREA, exportedOn: "2026-12-24" },
    ]);
  });

  it("includes the prices once they are exported from real listings", () => {
    write(HOUSING_COST_DATA, housingLayerOf([]));

    expect(checkData(directory, now)).toContainEqual({ file: HOUSING_COST_DATA, exportedOn: "2026-12-26", readOn: "2026-12-26" });
  });

  it("tells the dates that the web shows next to that of each export", () => {
    const [file, exportedOn] = ["incidents.json", "2026-12-31"];

    expect(exportedFileText({ file, exportedOn })).toBe("incidents.json: exported on 2026-12-31");
    expect(exportedFileText({ file, exportedOn, scannedOn: "2026-12-30" })).toBe("incidents.json: exported on 2026-12-31, scannedOn 2026-12-30");
    expect(exportedFileText({ file, exportedOn, scannedOn: null })).toBe("incidents.json: exported on 2026-12-31, scannedOn not known: some feed has no scan that reached the end, so the web will not show it");
    expect(exportedFileText({ file, exportedOn, readOn: "2026-12-26" })).toBe("incidents.json: exported on 2026-12-31, readOn 2026-12-26");
  });

  it("refuses the files exported before they said how recent their data is, and says how to export them again", () => {
    write(INCIDENTS, { version: 4, urbanArea: "gran-santa-fe", generatedAt, incidents: [] });
    expect(() => checkData(directory, now)).toThrow(/incidents\.json cannot be published, so nothing was: it was exported in another format\. .*pipeline export`$/);

    write(INCIDENTS, { version: EXPORT_SCHEMA_VERSION, urbanArea: "gran-santa-fe", generatedAt, scannedOn: null, incidents: [] });
    // Written as JSON, an undefined field is not there.
    write(HOUSING_COST_DATA, { ...housingLayerOf([]), version: 1, readOn: undefined });
    expect(() => checkData(directory, now)).toThrow(/housing-cost-layer\.json cannot be published, so nothing was: it was exported in another format\. .*pipeline housing-cost <file>`$/);
  });

  it("refuses prices whose day is not of their month", () => {
    write(HOUSING_COST_DATA, housingLayerOf([], {}, { month: "2026-12", readOn: "2026-11-30" }));

    expect(() => checkData(directory, now)).toThrow(/housing-cost-layer\.json cannot be published.*the day of the reading is not in its month/s);
  });

  it("never includes prices made with made-up listings", () => {
    write(HOUSING_COST_DATA, housingLayerOf([], {}, { listingSource: "synthetic" }));

    expect(() => checkData(directory, now)).toThrow(/housing-cost-layer\.json cannot be published, so nothing was: it was made with made-up listings/);
  });

  it("refuses prices that the web could not read", () => {
    write(HOUSING_COST_DATA, { ...housingLayerOf([]), month: "2026-13" });

    expect(() => checkData(directory, now)).toThrow(/housing-cost-layer\.json cannot be published/);
  });

  it.each([
    ["2026-05", "2026-08-31T15:00:00.000Z"],
    // Santa Fe is three hours behind: there it is still March 31.
    ["2026-12", "2027-04-01T02:59:59.000Z"],
  ])("includes the prices of %s until the third month after ends, as at %s", (month, lastInstant) => {
    write(HOUSING_COST_DATA, housingLayerOf([], {}, { month }));

    expect(checkData(directory, lastInstant)).toContainEqual({ file: HOUSING_COST_DATA, exportedOn: "2026-12-26", readOn: `${month}-26` });
  });

  it.each([
    ["2026-05", "2026-09-01T03:00:00.000Z"],
    ["2026-12", "2027-04-01T03:00:00.000Z"],
    ["2026-12", "2027-12-15T15:00:00.000Z"],
  ])("refuses the prices of %s from the fourth month on, as at %s, and says what to do", (month, expiredAt) => {
    write(HOUSING_COST_DATA, housingLayerOf([], {}, { month }));

    expect(() => checkData(directory, expiredAt)).toThrow(
      new RegExp(`housing-cost-layer\\.json cannot be published, so nothing was: its prices are from ${month}.*pipeline housing-cost.*or delete the file to publish only the security Layer`),
    );
  });

  it.each([
    ["size of the Cells", { h3Resolution: 9 }],
    ["weight of the neighbors", { neighborRingWeights: [0.7, 0.5, 0.25] }],
    ["least dwellings", { minDwellingsPerKm2: 20 }],
  ])("refuses prices made over a grid with another %s, which cannot be crossed with the Incidents", (_, grid) => {
    write(HOUSING_COST_DATA, housingLayerOf([]));
    write(SECURITY, layerOf([], { parameters: grid }));

    expect(() => checkData(directory, now)).toThrow(/housing-cost-layer\.json cannot be published, so nothing was: .*another grid.*pipeline housing-cost/);
  });

  it("needs every other file", () => {
    rmSync(join(directory, SECURITY));

    expect(() => checkData(directory, now)).toThrow(/missing.*\n {2}apps\/web\/public\/data\/gran-santa-fe\/security-layer\.json\n/);
  });
});
