/**
 * Extracts the 2022 census tracts (radios censales) that touch the Gran Santa Fe urban area, with their dwellings,
 * from the dataset published at source.coop (see docs/census-2022.md). Downloads the country's file (62 MB), checks
 * its sha256 and writes the tracts to a versioned file.
 *
 * Run with `pnpm -F @habitat/pipeline extract-census-tracts`, then `pnpm -F @habitat/pipeline pipeline seed` to load
 * them.
 */
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { CENSUS_SOURCE } from "@habitat/shared";
import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { type CensusRow, DATASET_URL, downloadTracts, TRACTS_DATASET_FILE, tractsTouching } from "./census-dataset.ts";

const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
const TRACTS_FILE = new URL("../src/urban-areas/infrastructure/gran-santa-fe-census-2022.json", import.meta.url);

async function download(url: string): Promise<Buffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`source.coop answered ${response.status} for ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

const { file, version, sha256 } = await downloadTracts(download);
const rows = (await parquetReadObjects({
  // A copy with its own ArrayBuffer, which is what the reader takes.
  file: new Uint8Array(file).buffer,
  compressors,
  columns: ["COD_2022", "VIV_TOT_P", "geometry"],
})) as CensusRow[];
const tracts = tractsTouching(rows, GRAN_SANTA_FE.polygon);

const source = {
  url: `${DATASET_URL}/${TRACTS_DATASET_FILE}`,
  name: CENSUS_SOURCE.name,
  attribution: CENSUS_SOURCE.attribution,
  version,
  sha256,
};
// One tract per line, so that a new version diffs by tract.
const lines = tracts.map((tract) => `    ${JSON.stringify(tract)}`);
await writeFile(TRACTS_FILE, `{\n  "source": ${JSON.stringify(source, null, 2).replaceAll("\n", "\n  ")},\n  "tracts": [\n${lines.join(",\n")}\n  ]\n}\n`);

const dwellings = tracts.reduce((total, tract) => total + tract.dwellings, 0);
console.log(`Wrote ${tracts.length} of ${rows.length} tracts, with ${dwellings} dwellings, from version ${version} into ${fileURLToPath(TRACTS_FILE)}`);
