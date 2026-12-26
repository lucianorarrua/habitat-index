/**
 * Traces the Gran Santa Fe urban area (Núcleo urbano) from the IGN's official municipal boundaries (see
 * docs/gran-santa-fe-urban-area.md). Downloads the `ign:municipio` features by their `in1` code, writes the
 * union of Santa Fe and Santo Tomé as the urban area's polygon, and writes the neighboring municipalities,
 * which stay outside the urban area, as a fixture for the boundary tests.
 *
 * Run with `pnpm -F @habitat/pipeline trace-gran-santa-fe`, then `pnpm -F @habitat/pipeline pipeline seed` to
 * load the new polygon.
 */
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { union, type Geom } from "polyclip-ts";
import type { MultiPolygon } from "../src/urban-areas/index.ts";

const WFS_URL = "https://wms.ign.gob.ar/geoserver/wfs";
const LAYER = "ign:municipio";
const WFS_TIMEOUT_MS = 60_000;

/** Municipalities whose union is the urban area. Filtered by `in1`, never by name: Corrientes has another Santo Tomé. */
const URBAN_AREA_MUNICIPALITIES = { "820147": "Santa Fe", "820154": "Santo Tomé" } as const;
/** Bordering municipalities, downloaded only for the boundary tests. */
const NEIGHBORS = {
  "820142": "Recreo",
  "820143": "San José del Rincón",
  "820158": "Sauce Viejo",
  "823001": "Monte Vera",
} as const;

const URBAN_AREA_FILE = new URL("../src/urban-areas/infrastructure/gran-santa-fe.json", import.meta.url);
const NEIGHBORS_FILE = new URL("../test/fixtures/gran-santa-fe-neighbors.json", import.meta.url);

type Municipality = { in1: string; name: string; geometry: MultiPolygon };

async function downloadMunicipalities(codes: string[]): Promise<Municipality[]> {
  const url = new URL(WFS_URL);
  url.search = new URLSearchParams({
    service: "WFS",
    version: "1.1.0",
    request: "GetFeature",
    typeName: LAYER,
    outputFormat: "application/json",
    srsName: "EPSG:4326",
    CQL_FILTER: `in1 IN (${codes.map((code) => `'${code}'`).join(",")})`,
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(WFS_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`The IGN WFS answered ${response.status} for ${url}`);
  const body = (await response.json()) as {
    features: { properties: { in1: string; nam: string }; geometry: MultiPolygon }[];
  };
  const municipalities = body.features.map(({ properties, geometry }) => {
    if (geometry.type !== "MultiPolygon") throw new Error(`${properties.nam} is a ${geometry.type}, not a MultiPolygon`);
    return { in1: properties.in1, name: properties.nam, geometry };
  });
  const missing = codes.filter((code) => !municipalities.some((municipality) => municipality.in1 === code));
  if (missing.length > 0 || municipalities.length !== codes.length) {
    throw new Error(`Expected one feature per in1 code; missing ${missing.join(", ") || "none"}, got ${municipalities.length}`);
  }
  // Sorted by code so that the output does not depend on the order the WFS returns.
  return municipalities.sort((a, b) => a.in1.localeCompare(b.in1));
}

/** Pretty-printed JSON with one `[longitude, latitude]` pair per line, so that a new download diffs by vertex. */
const toDiffableJson = (value: unknown) =>
  `${JSON.stringify(value, null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, "[$1, $2]")}\n`;

/** The download date is the geometry's version: the IGN data carry no validity date. */
const downloadedOn = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const municipalities = await downloadMunicipalities([...Object.keys(URBAN_AREA_MUNICIPALITIES), ...Object.keys(NEIGHBORS)]);
const urbanAreaMunicipalities = municipalities.filter((municipality) => municipality.in1 in URBAN_AREA_MUNICIPALITIES);
const neighbors = municipalities.filter((municipality) => municipality.in1 in NEIGHBORS);

const [first, ...rest] = urbanAreaMunicipalities.map((municipality) => municipality.geometry.coordinates as Geom);
const polygon: MultiPolygon = { type: "MultiPolygon", coordinates: union(first!, ...rest) };

const source = { wfs: WFS_URL, layer: LAYER, downloadedOn, attribution: "FUENTE: Instituto Geográfico Nacional de la República Argentina" };

await writeFile(
  URBAN_AREA_FILE,
  toDiffableJson({
    type: "Feature",
    properties: { ...source, municipalities: urbanAreaMunicipalities.map(({ in1, name }) => ({ in1, name })) },
    geometry: polygon,
  }),
);
await writeFile(
  NEIGHBORS_FILE,
  toDiffableJson({
    type: "FeatureCollection",
    features: neighbors.map(({ in1, name, geometry }) => ({ type: "Feature", properties: { ...source, in1, name }, geometry })),
  }),
);

console.log(`Traced the urban area from ${urbanAreaMunicipalities.map((m) => m.name).join(" + ")} into ${fileURLToPath(URBAN_AREA_FILE)}`);
console.log(`Wrote ${neighbors.map((m) => m.name).join(", ")} into ${fileURLToPath(NEIGHBORS_FILE)}`);
