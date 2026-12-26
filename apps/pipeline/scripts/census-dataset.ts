/** Reads the 2022 census tracts from the dataset published at source.coop (see docs/census-2022.md). */
import { createHash } from "node:crypto";
import { type Geom, intersection } from "polyclip-ts";
import type { CensusTract, MultiPolygon } from "../src/urban-areas/index.ts";

export const DATASET_URL = "https://data.source.coop/nlebovits/censo-argentino/2022";
export const TRACTS_DATASET_FILE = "radios.parquet";

export type Download = (url: string) => Promise<Buffer>;

/** The columns read from the file: the tract's code, its dwellings and its boundary in WGS84. */
export type CensusRow = {
  COD_2022: string;
  VIV_TOT_P: number | null;
  geometry: { type: "Polygon"; coordinates: [number, number][][] } | MultiPolygon;
};

type Versions = { current_version: string; versions: { version: string; assets: Record<string, { sha256: string }> }[] };

/** Downloads the current version of the tracts file and checks it against the sha256 the dataset publishes for it. */
export async function downloadTracts(download: Download): Promise<{ file: Buffer; version: string; sha256: string }> {
  const { current_version: version, versions } = JSON.parse((await download(`${DATASET_URL}/versions.json`)).toString("utf8")) as Versions;
  const published = versions.find((entry) => entry.version === version)?.assets[TRACTS_DATASET_FILE]?.sha256;
  if (!published) throw new Error(`The dataset publishes no sha256 of ${TRACTS_DATASET_FILE} for its current version, ${version}`);

  const file = await download(`${DATASET_URL}/${TRACTS_DATASET_FILE}`);
  const sha256 = createHash("sha256").update(file).digest("hex");
  if (sha256 !== published) {
    throw new Error(`The sha256 of the downloaded ${TRACTS_DATASET_FILE} is ${sha256}, but version ${version} publishes ${published}`);
  }
  return { file, version, sha256 };
}

/** About a millimetre: the source's coordinates carry floating-point noise beyond it. */
const roundCoordinate = (degrees: number) => Number(degrees.toFixed(8));

type Box = { west: number; south: number; east: number; north: number };

function boxOf({ coordinates }: MultiPolygon): Box {
  const box: Box = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  for (const [longitude, latitude] of coordinates.flat(2)) {
    box.west = Math.min(box.west, longitude);
    box.east = Math.max(box.east, longitude);
    box.south = Math.min(box.south, latitude);
    box.north = Math.max(box.north, latitude);
  }
  return box;
}

const boxesOverlap = (a: Box, b: Box) => a.west <= b.east && b.west <= a.east && a.south <= b.north && b.south <= a.north;

/** The tracts that share some area with the polygon, sorted by code and whole: never clipped to it. */
export function tractsTouching(rows: CensusRow[], polygon: MultiPolygon): CensusTract[] {
  const area = boxOf(polygon);
  return rows
    .map(({ COD_2022: code, VIV_TOT_P: dwellings, geometry }) => {
      const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
      return { code, dwellings, geometry: { type: "MultiPolygon", coordinates: polygons } satisfies MultiPolygon };
    })
    .filter(
      ({ geometry }) =>
        boxesOverlap(boxOf(geometry), area) && intersection(geometry.coordinates as Geom, polygon.coordinates as Geom).length > 0,
    )
    .map(({ code, dwellings, geometry }) => {
      if (dwellings === null) throw new Error(`The census tract ${code} has no dwelling count`);
      const coordinates = geometry.coordinates.map((rings) =>
        rings.map((ring) => ring.map(([longitude, latitude]): [number, number] => [roundCoordinate(longitude), roundCoordinate(latitude)])),
      );
      return { code, dwellings, geometry: { type: "MultiPolygon" as const, coordinates } };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}
