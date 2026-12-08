import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { urbanAreaExportSchema } from "@habitat/shared";
import { beforeEach, describe, expect, it } from "vitest";
import {
  exportUrbanArea,
  fileUrbanAreaExportTarget,
  GRAN_SANTA_FE,
  InvalidUrbanAreaExport,
  UrbanAreaNotFound,
  type UrbanAreaRepository,
} from "../src/urban-areas/index.ts";
import { usePipeline } from "./harness.ts";

let target: string;
const pipeline = usePipeline({ exportDirectory: () => target });

beforeEach(async () => {
  target = await mkdtemp(join(tmpdir(), "habitat-export-"));
});

async function readExport(slug: string) {
  return urbanAreaExportSchema.parse(JSON.parse(await readFile(join(target, slug, "urban-area.json"), "utf8")));
}

describe("export an urban area's name and source", () => {
  it("writes a valid file with the source and version of the loaded polygon", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    await pipeline.exportUrbanArea("gran-santa-fe");

    const exported = await readExport("gran-santa-fe");
    expect(exported).toMatchObject({
      slug: "gran-santa-fe",
      name: "Gran Santa Fe",
      source: {
        name: "IGN",
        attribution: "FUENTE: Instituto Geográfico Nacional de la República Argentina",
        version: GRAN_SANTA_FE.source.version,
      },
    });
  });

  it("loading the urban area again replaces its source", async () => {
    await pipeline.loadUrbanArea({ ...GRAN_SANTA_FE, source: { ...GRAN_SANTA_FE.source, version: "2020-01-01" } });
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);

    await pipeline.exportUrbanArea("gran-santa-fe");

    expect((await readExport("gran-santa-fe")).source.version).toBe(GRAN_SANTA_FE.source.version);
  });

  it("fails and writes nothing when the urban area is not loaded", async () => {
    await expect(pipeline.exportUrbanArea("rosario")).rejects.toThrow(UrbanAreaNotFound);
    expect(await readdir(target)).toEqual([]);
  });

  // A row loaded before the source columns existed has them null until the urban area is loaded again.
  // This case feeds the use case from an in-memory repository: it still proves the export validates
  // before writing.
  it("fails and writes nothing when the loaded urban area has no source", async () => {
    const repoWithoutSource: UrbanAreaRepository = {
      save: () => Promise.reject(new Error("not used")),
      contains: () => Promise.reject(new Error("not used")),
      find: () => Promise.resolve({ slug: "gran-santa-fe", name: "Gran Santa Fe", source: null }),
    };
    const exportWithoutSource = exportUrbanArea(repoWithoutSource, fileUrbanAreaExportTarget(() => target));

    const failure = exportWithoutSource("gran-santa-fe");
    await expect(failure).rejects.toThrow(InvalidUrbanAreaExport);
    await expect(failure).rejects.toThrow(/has no source.*run `pipeline seed`/);
    expect(await readdir(target)).toEqual([]);
  });
});
