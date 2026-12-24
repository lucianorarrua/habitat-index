// PROTOTYPE (#45), never on main: writes what the browser needs to compute the security Layer at any of the three
// Cell sizes, next to the exported files. It only reads the database.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { connect } from "@habitat/db";
import type { IncidentExport } from "@habitat/shared";
import { countedIncidents } from "./layers/application/export-security-layer.ts";
import { cellsTouching } from "./layers/domain/grid.ts";
import { drizzleLayerAreaRepository } from "./layers/index.ts";
import { GRAN_SANTA_FE } from "./urban-areas/index.ts";

const { slug } = GRAN_SANTA_FE;
const folder = fileURLToPath(new URL(`../../web/public/data/${slug}/`, import.meta.url));
const { incidents } = JSON.parse(await readFile(`${folder}incidents.json`, "utf8")) as IncidentExport;

const { db, close } = connect(process.env.DATABASE_URL!);
try {
  const areas = drizzleLayerAreaRepository(db);
  const polygon = (await areas.polygon(slug))!;
  const dwellings: Record<string, number> = {};
  let source;
  for (const resolution of [7, 8, 9]) {
    const placed = countedIncidents(incidents, resolution).flatMap(({ placedIn }) => placedIn.map(({ cell }) => cell));
    const census = (await areas.dwellingDensity(slug, new Set([...cellsTouching(polygon, resolution), ...placed])))!;
    source = census.source;
    for (const [cell, density] of census.dwellingsPerKm2) dwellings[cell] = density;
    console.log(`Resolution ${resolution}: ${census.dwellingsPerKm2.size} Cells`);
  }
  await writeFile(`${folder}prototype-grid.json`, JSON.stringify({ polygon, source, dwellings, configured: GRAN_SANTA_FE.securityIndex }));
} finally {
  await close();
}
