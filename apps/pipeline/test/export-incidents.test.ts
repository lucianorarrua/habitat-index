import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CrimeType, incidentExportSchema } from "@habitat/shared";
import { beforeEach, describe, expect, it } from "vitest";
import {
  exportIncidents,
  fileExportTarget,
  type IncidentRepository,
  InvalidExport,
  UrbanAreaNotLoaded,
} from "../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { usePipeline } from "./harness.ts";

let target: string;
const pipeline = usePipeline({ exportDirectory: () => target });

beforeEach(async () => {
  target = await mkdtemp(join(tmpdir(), "habitat-export-"));
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
});

async function readExport(slug: string) {
  return incidentExportSchema.parse(JSON.parse(await readFile(join(target, slug, "incidents.json"), "utf8")));
}

describe("export an urban area's Incidents", () => {
  it("writes a valid file with the Incidents that fall inside the urban area", async () => {
    await pipeline.recordIncident({ crimeType: "robo_con_arma", occurredOn: "2025-09-23", coordinates: { longitude: -60.7, latitude: -31.633 } });
    await pipeline.recordIncident({ crimeType: "homicidio", occurredOn: "2025-09-24", coordinates: { longitude: -60.523, latitude: -31.732 } });

    await pipeline.exportIncidents("gran-santa-fe");

    const exported = await readExport("gran-santa-fe");
    expect(exported.urbanArea).toBe("gran-santa-fe");
    expect(exported.incidents).toEqual([
      { id: expect.any(String), crimeType: "robo_con_arma", occurredOn: "2025-09-23", coordinates: [-60.7, -31.633] },
    ]);
  });

  it("writes an empty file for a loaded urban area without Incidents", async () => {
    await pipeline.exportIncidents("gran-santa-fe");

    expect((await readExport("gran-santa-fe")).incidents).toEqual([]);
  });

  it("fails and writes nothing when the urban area is not loaded", async () => {
    await pipeline.recordIncident({ crimeType: "robo_con_arma", occurredOn: "2025-09-23", coordinates: { longitude: -60.7, latitude: -31.633 } });

    await expect(pipeline.exportIncidents("rosario")).rejects.toThrow(UrbanAreaNotLoaded);
    expect(await readdir(target)).toEqual([]);
  });

  it("the database rejects a crime type outside the taxonomy", async () => {
    await expect(
      pipeline.recordIncident({
        crimeType: "nonexistent_type" as CrimeType,
        occurredOn: "2025-09-23",
        coordinates: { longitude: -60.7, latitude: -31.633 },
      }),
    ).rejects.toThrow();
  });

  // The CHECK constraint keeps an invalid crime type out of PostGIS, so this case feeds the use case
  // from an in-memory repository: it still proves the export validates before writing.
  it("fails and writes nothing when the file does not match the shared schema", async () => {
    const repoWithInvalidData: IncidentRepository = {
      record: () => Promise.reject(new Error("not used")),
      hasAny: () => Promise.resolve(true),
      extracted: () => Promise.resolve([]),
      withinUrbanArea: () =>
        Promise.resolve([
          {
            id: "1",
            crimeType: "nonexistent_type" as CrimeType,
            occurredOn: "2025-09-23",
            coordinates: { longitude: -60.7, latitude: -31.633 },
          },
        ]),
    };
    const exportWithInvalidData = exportIncidents(repoWithInvalidData, fileExportTarget(() => target));

    await expect(exportWithInvalidData("gran-santa-fe")).rejects.toThrow(InvalidExport);
    expect(await readdir(target)).toEqual([]);
  });
});
