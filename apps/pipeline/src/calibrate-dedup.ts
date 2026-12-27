import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { connect } from "@habitat/db";
import { expectedErrorMessage } from "./cli-errors.ts";
import { goldPairs, type GoldPair, type PlacedGold, looseQuestions, summarizeUnlocated, unlocatedMatches, within } from "./evaluation/dedup-calibration.ts";
import { readGoldenIncidents } from "./evaluation/golden-set.ts";
import { geocodersFor, geocodingServices } from "./geocoders.ts";
import { fetchHttpClient } from "./http/http-client.ts";
import {
  DEDUP_RADIUS_METERS,
  DEDUP_WINDOW_DAYS,
  type Geocoder,
  type GeocodedPlace,
  GeocodingHalt,
  isCallFailure,
  isSureDuplicate,
  judgeFrom,
  locateWith,
  type PlaceQuery,
  SURE_DUPLICATE_METERS,
  UNLOCATED_CANDIDATES,
} from "./incidents/index.ts";
import { photonServerFrom } from "./settings.ts";
import { GRAN_SANTA_FE } from "./urban-areas/index.ts";

/**
 * Calibrates deduplication's thresholds against the golden set's duplicate groups, outside the test
 * suite because it geocodes every labeled Incident through the real geocoders (see `geocodersFor`), at
 * one request per second per host, or at full speed with a local Photon (`PHOTON_URL`). It needs the pipeline's database,
 * which keeps what they answer and the pace they are asked at. For a grid of radii and windows it reports how many true duplicate
 * pairs become candidates (recall) and how many distinct pairs do too (each one a model call, or a
 * wrong merge when it also meets the "sure" rule). It also measures the matching of an
 * Incident with no place against the located ones, and the most model calls it costs, without
 * asking for a place named in common as deduplication does. The chosen values live in
 * `incidents/domain/placement.ts` and docs/deduplication-calibration.md.
 *
 *   pnpm -F @habitat/pipeline calibrate-dedup [--places places.json] [--judge claude-code:claude-sonnet-5-6] [--out report.json]
 *
 * `--places` caches what the geocoders answered to each query, so a later run only asks what is missing. An
 * answer given while a geocoder was failing is not cached, since that geocoder may have placed it better.
 * Use a new file after changing a geocoder or `PHOTON_URL`: the file does not tell which server answered. The database already keeps each service's answers; the file is for repeating
 * a measurement over the very same places.
 *
 * `--judge` also asks that model about every pair that only the comparisons with no useful distance ask about, and tells
 * how many distinct Incidents it would have merged: any at all means those comparisons must not be used as they are.
 */
const { values } = parseArgs({ options: { places: { type: "string" }, judge: { type: "string" }, out: { type: "string" } } });
const GOLDEN_SET = fileURLToPath(new URL("../../../evals/golden-set", import.meta.url));

const incidents = await readGoldenIncidents(GOLDEN_SET);

/** Where a query was placed and by which geocoder; both null when none could. */
type Located = { place: GeocodedPlace | null; geocoder: string | null };
/** The `--places` file: each answer by the query that got it. */
type PlacesCache = Record<string, Located>;

async function readPlaces(file: string | undefined): Promise<PlacesCache> {
  if (!file) return {};
  let content: string;
  try {
    content = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
  const cache = JSON.parse(content);
  // It used to be a list of places that did not say which geocoder gave each, nor whether one had failed.
  if (Array.isArray(cache)) throw new Error(`${file} has the old format, which does not say which geocoder placed each Incident: give --places a new file.`);
  return cache;
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is missing (see .env in the repo root).");
const { db, close } = connect(url);
/** How many Incidents each geocoder failed on, even when the next one placed them. */
const errors: Record<string, number> = {};

/** `locateWith` hides a failure when another geocoder answers: this counts it on the way. */
function countingErrors(geocoder: Geocoder): Geocoder {
  errors[geocoder.name] ??= 0;
  return {
    name: geocoder.name,
    async locate(query) {
      try {
        return await geocoder.locate(query);
      } catch (error) {
        if (error instanceof GeocodingHalt) throw error;
        errors[geocoder.name]!++;
        process.stderr.write(`\n${geocoder.name} failed: ${error}\n`);
        throw error;
      }
    },
  };
}
const totalErrors = () => Object.values(errors).reduce((sum, count) => sum + count, 0);

async function geocodeAll(): Promise<Located[]> {
  const geocoders = geocodersFor(GRAN_SANTA_FE, geocodingServices(db, { http: fetchHttpClient(), photon: photonServerFrom(process.env.PHOTON_URL) })).map(countingErrors);
  const cache = await readPlaces(values.places);
  const answers: Located[] = [];
  for (const [i, incident] of incidents.entries()) {
    const query: PlaceQuery = {
      locationText: incident.locationText,
      neighborhood: incident.neighborhood,
      locality: incident.locality,
      precision: incident.locationPrecision,
    };
    const key = JSON.stringify(query);
    let answer = cache[key];
    if (!answer) {
      const errorsBefore = totalErrors();
      const located = await locateWith(geocoders, query);
      answer = { place: located.place, geocoder: located.place ? located.geocoder : null };
      if (totalErrors() === errorsBefore) cache[key] = answer;
    }
    answers.push(answer);
    process.stderr.write(`\rGeocoded ${i + 1}/${incidents.length}`);
  }
  process.stderr.write("\n");
  if (values.places) await writeFile(values.places, JSON.stringify(cache));
  return answers;
}

const answers = await geocodeAll()
  .finally(close)
  .catch((error: unknown): never => {
    // As in main.ts: an error the operator caused prints its message alone.
    const message = expectedErrorMessage(error);
    if (message === undefined) throw error;
    process.stderr.write(`${message}\n`);
    process.exit(1);
  });
const placed: PlacedGold[] = incidents.map((incident, i) => ({ ...incident, place: answers[i]!.place }));
const isLocated = ({ place }: Located) => place !== null && place.precision !== "none";
const geocoding = {
  incidents: incidents.length,
  /** Placed finer than a locality, by geocoder. */
  located: Object.fromEntries(Object.keys(errors).map((name) => [name, answers.filter((a) => isLocated(a) && a.geocoder === name).length])),
  localityOnly: answers.filter((a) => a.place !== null && !isLocated(a)).length,
  notFound: answers.filter((a) => a.place === null).length,
  errors,
};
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

const byGeocoder = (counts: Record<string, number>) => Object.entries(counts).map(([name, count]) => `${name} ${count}`).join(", ");
console.log(
  `Labeled Incidents: ${geocoding.incidents}; geocoded finer than a locality: ${answers.filter(isLocated).length} (${byGeocoder(geocoding.located)}); ` +
    `only their locality found: ${geocoding.localityOnly}; not found: ${geocoding.notFound}.`,
);
console.log(`Incidents each geocoder failed on: ${byGeocoder(errors)}.${totalErrors() > 0 ? " NOT A CLEAN MEASUREMENT: run it again." : ""}`);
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
const unlocated = unlocatedMatches(placed, DEDUP_RADIUS_METERS, DEDUP_WINDOW_DAYS, GRAN_SANTA_FE.cities);
// The same cap as when the candidates are the ones with no place.
const unlocatedSummary = summarizeUnlocated(unlocated, UNLOCATED_CANDIDATES);
/** Not even their locality was found, so nothing tells they lie outside: they would stay pending too. */
const outsideNotFound = placed.filter((p) => !p.inUrbanArea && p.place === null);
console.log(
  `Incidents of the urban area with no place: ${unlocatedSummary.unlocated}; with a located candidate: ${unlocatedSummary.withCandidates}, ` +
    `the right one among them in ${unlocatedSummary.withTheirIncident}. ` +
    `Model calls: ${unlocatedSummary.modelCalls} if it recognizes each, ${unlocatedSummary.modelCallsAtMost} at most.`,
);
for (const { incident, candidates } of unlocated.filter((match) => match.candidates.length > 0)) {
  console.log(`  ${incident.publicationId} (${incident.duplicateGroup}): ${candidates.map((c) => `${c.publicationId} (${c.duplicateGroup})`).join(", ")}`);
}
console.log(`Incidents labeled outside the urban area that would stay pending, with no place found: ${outsideNotFound.length}.`);
const loose = looseQuestions(placed, GRAN_SANTA_FE.cities);
console.log(`Pairs compared with no distance: ${loose.filter((q) => q.same).length} of one Incident, ${loose.filter((q) => !q.same).length} of two.`);
if (values.judge) {
  const { answers } = await judgeFrom(values.judge).judge(loose.map(({ question }) => question));
  const verdicts = loose.map(({ question: { a, b }, same }, i) => {
    const answer = answers[i]!;
    return { expected: same ? "same" : "different", verdict: isCallFailure(answer) ? "failed" : answer.verdict, a: `${a.id} ${a.title} (${a.locationText})`, b: `${b.id} ${b.title} (${b.locationText})` };
  });
  console.table(verdicts);
  const count = (expected: string, verdict: string) => verdicts.filter((v) => v.expected === expected && v.verdict === verdict).length;
  console.log(`${values.judge}: merged ${count("same", "same")} right and ${count("different", "same")} WRONG.`);
}
if (values.out) {
  await writeFile(values.out, JSON.stringify({ geocoding, grid, unlocated: { ...unlocatedSummary, outsideNotFound: outsideNotFound.length }, missed: missed.map(({ a, b, meters, days }) => ({ group: a.duplicateGroup, meters, days, a: a.locationText, b: b.locationText })) }, null, 2));
}
