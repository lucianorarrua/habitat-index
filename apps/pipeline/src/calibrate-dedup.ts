import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { callsFor, findsItsIncident, goldPairs, type GoldPair, type PlacedGold, unlocatedMatches, within } from "./evaluation/dedup-calibration.ts";
import { readGoldenIncidents } from "./evaluation/golden-set.ts";
import { fetchHttpClient } from "./http/http-client.ts";
import {
  DEDUP_RADIUS_METERS,
  DEDUP_WINDOW_DAYS,
  type GeocodedPlace,
  georefGeocoder,
  isSureDuplicate,
  locateWith,
  photonGeocoder,
  SURE_DUPLICATE_METERS,
  UNLOCATED_CANDIDATES,
} from "./incidents/index.ts";
import { GRAN_SANTA_FE } from "./urban-areas/index.ts";

/**
 * Calibrates deduplication's thresholds against the golden set's duplicate groups, outside the test
 * suite because it geocodes every labeled Incident through the real geocoders (Georef, then Photon), at
 * one request per second per host. For a grid of radii and windows it reports how many true duplicate
 * pairs become candidates (recall) and how many distinct pairs do too (each one a model call, or a
 * wrong merge when it also meets the "sure" rule). It also measures the matching not done yet: an Incident
 * with no place against the located ones, and the model calls it would cost. The chosen values live in
 * `incidents/domain/placement.ts` and docs/calibracion-deduplicacion.md.
 *
 *   pnpm -F @habitat/pipeline calibrate-dedup [--places places.json] [--out report.json]
 *
 * `--places` caches the geocoded places: read when it exists, written when it does not.
 */
const { values } = parseArgs({ options: { places: { type: "string" }, out: { type: "string" } } });
const GOLDEN_SET = fileURLToPath(new URL("../../../evals/golden-set", import.meta.url));

const incidents = await readGoldenIncidents(GOLDEN_SET);

async function geocodeAll(): Promise<(GeocodedPlace | null)[]> {
  const http = fetchHttpClient();
  const { province, mainLocality } = GRAN_SANTA_FE;
  const geocoders = [georefGeocoder({ http, province, defaultLocality: mainLocality }), photonGeocoder({ http, state: province, defaultLocality: mainLocality })];
  const places: (GeocodedPlace | null)[] = [];
  for (const [i, incident] of incidents.entries()) {
    const { place } = await locateWith(geocoders, {
      locationText: incident.locationText,
      neighborhood: incident.neighborhood,
      locality: incident.locality,
      precision: incident.locationPrecision,
    });
    places.push(place);
    process.stderr.write(`\rGeocoded ${i + 1}/${incidents.length}`);
  }
  process.stderr.write("\n");
  return places;
}

let places: (GeocodedPlace | null)[];
try {
  places = JSON.parse(await readFile(values.places ?? "", "utf8"));
} catch {
  places = await geocodeAll();
  if (values.places) await writeFile(values.places, JSON.stringify(places));
}
const placed: PlacedGold[] = incidents.map((incident, i) => ({ ...incident, place: places[i] ?? null }));
const { duplicates, distinct } = goldPairs(placed);

const grid = [];
for (const meters of [150, 300, 500, 750, 1000, 1500, 2000, 3000]) {
  // 14 and 30 days are no real window: they show how the false candidates grow with more Incidents around.
  for (const days of [0, 1, 2, 3, 5, 14, 30]) {
    grid.push({
      meters,
      days,
      duplicatePairsFound: within(duplicates, meters, days).length,
      ofDuplicatePairs: duplicates.length,
      distinctCandidates: within(distinct, meters, days).length,
    });
  }
}
/** The pipeline's own "sure" rule, applied to a labeled pair. */
const asDated = (incident: PlacedGold) => ({
  occurredOn: incident.occurredOn,
  occurredOnApproximate: incident.approximate,
  geocodedPrecision: incident.place?.precision ?? null,
});
const sure = ({ a, b, meters }: GoldPair) => isSureDuplicate(asDated(a), asDated(b), meters);
const sureWrong = distinct.filter(sure);
const sureRight = duplicates.filter(sure);
const missed = duplicates.filter((p) => p.meters > DEDUP_RADIUS_METERS || p.days > DEDUP_WINDOW_DAYS);

console.log(
  `Labeled Incidents: ${incidents.length}; geocoded finer than a locality: ${placed.filter((p) => p.place && p.place.precision !== "none").length}.`,
);
console.log(`Same-type pairs from different Publications: ${duplicates.length} duplicates, ${distinct.length} distinct.`);
console.table(grid);
console.log(
  `With ${DEDUP_RADIUS_METERS} m and ±${DEDUP_WINDOW_DAYS} days: ${duplicates.length - missed.length}/${duplicates.length} duplicate pairs are candidates, ` +
    `${within(distinct, DEDUP_RADIUS_METERS, DEDUP_WINDOW_DAYS).length} distinct pairs too.`,
);
console.log(`"Sure" rule (${SURE_DUPLICATE_METERS} m, same exact day, both precise): ${sureRight.length} duplicate pairs merged without a model, ${sureWrong.length} distinct pairs wrongly merged.`);
for (const pair of missed) {
  console.log(
    `  missed ${pair.a.duplicateGroup}: ${Math.round(pair.meters)} m, ${pair.days} d — "${pair.a.locationText}" (${pair.a.place?.precision}) / "${pair.b.locationText}" (${pair.b.place?.precision})`,
  );
}
const unlocated = unlocatedMatches(placed, DEDUP_WINDOW_DAYS);
const comparable = unlocated.filter(({ candidates }) => candidates.length > 0);
const calls = (recognized: boolean) => comparable.reduce((sum, match) => sum + callsFor(match, UNLOCATED_CANDIDATES, recognized), 0);
const unlocatedSummary = {
  unlocated: unlocated.length,
  withCandidates: comparable.length,
  withTheirIncident: comparable.filter((match) => findsItsIncident(match, UNLOCATED_CANDIDATES)).length,
  modelCalls: calls(true),
  modelCallsAtMost: calls(false),
};
console.log(
  `Incidents of the urban area with no place: ${unlocatedSummary.unlocated}; with a located candidate: ${unlocatedSummary.withCandidates}, ` +
    `the right one among them in ${unlocatedSummary.withTheirIncident}. ` +
    `Model calls: ${unlocatedSummary.modelCalls} if it recognizes each, ${unlocatedSummary.modelCallsAtMost} at most.`,
);
for (const { incident, candidates } of comparable) {
  console.log(`  ${incident.publicationId} (${incident.duplicateGroup}): ${candidates.map((c) => `${c.publicationId} (${c.duplicateGroup})`).join(", ")}`);
}
if (values.out) {
  await writeFile(values.out, JSON.stringify({ grid, unlocated: unlocatedSummary, missed: missed.map(({ a, b, meters, days }) => ({ group: a.duplicateGroup, meters, days, a: a.locationText, b: b.locationText })) }, null, 2));
}
