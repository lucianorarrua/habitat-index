import { tmpdir } from "node:os";
import { connect, sql } from "@habitat/db";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { createPipeline } from "../src/composition.ts";
import type { HttpClient } from "../src/http/http-client.ts";
import { testDatabaseUrl } from "./env.ts";
import type { Geocoder, HistoryWindow, LlmStages } from "../src/incidents/index.ts";
import { GRAN_SANTA_FE, type UrbanArea } from "../src/urban-areas/index.ts";
import { fakeGeocoder } from "./fake-geocoder.ts";
import { fakeHttp } from "./fake-http.ts";
import { fakeLlm } from "./fake-llm.ts";

/**
 * Use-case harness: the pipeline wired with its real adapters against PostGIS, including the pg-boss
 * job queues, with an empty database before each test. Only the outside world is fake: tests pass a
 * fake `http` that serves recorded or hand-written responses, fake `llm` stages with scripted answers and
 * fake `geocoders` that know the places a test teaches them.
 * `jobs` is the pg-boss instance, for a test that needs a job in a given state.
 */
export function usePipeline({
  exportDirectory = tmpdir,
  http = fakeHttp().client,
  llm = fakeLlm().stages,
  geocoders = [fakeGeocoder().geocoder],
  now,
  history,
  backfillBudgetUsd,
  urbanArea = GRAN_SANTA_FE,
}: { exportDirectory?: () => string; http?: HttpClient; llm?: LlmStages; geocoders?: Geocoder[]; now?: () => Date; history?: HistoryWindow; backfillBudgetUsd?: number; urbanArea?: UrbanArea } = {}) {
  const url = testDatabaseUrl();
  const { db, close } = connect(url);
  // No cron or maintenance timers: a test runs jobs explicitly with `drainJobs()`.
  const jobs = new PgBoss({ connectionString: url, schedule: false, supervise: false });
  const pipeline = createPipeline(db, { exportDirectory, http, jobs, llm, geocoders: () => geocoders, urbanArea, assessment: { now }, history, backfillBudgetUsd: backfillBudgetUsd === undefined ? undefined : () => backfillBudgetUsd });

  beforeAll(async () => {
    await jobs.start();
    await pipeline.startWorkers();
  });
  beforeEach(async () => {
    await db.execute(sql`TRUNCATE incident, distinct_incident, duplicate_verdict, incident_publication, publication_assessment, llm_spend, llm_batch, llm_batch_request, census_tract, census_source, urban_area, publication, feed, source`);
    await jobs.deleteAllJobs();
  });
  afterAll(async () => {
    await jobs.stop({ graceful: false });
    await close();
  });

  return Object.assign(pipeline, { jobs });
}
