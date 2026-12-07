import { tmpdir } from "node:os";
import { connect, sql } from "@habitat/db";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { createPipeline } from "../src/composition.ts";
import type { HttpClient } from "../src/http/http-client.ts";
import { testDatabaseUrl } from "./env.ts";
import type { LlmStages } from "../src/incidents/index.ts";
import { fakeHttp } from "./fake-http.ts";
import { fakeLlm } from "./fake-llm.ts";

/**
 * Use-case harness: the pipeline wired with its real adapters against PostGIS, including the pg-boss
 * job queues, with an empty database before each test. Only the outside world is fake: tests pass a
 * fake `http` that serves recorded or hand-written responses and fake `llm` stages with scripted answers.
 * `jobs` is the pg-boss instance, for a test that needs a job in a given state.
 */
export function usePipeline({
  exportDirectory = tmpdir,
  http = fakeHttp().client,
  llm = fakeLlm().stages,
  now,
}: { exportDirectory?: () => string; http?: HttpClient; llm?: LlmStages; now?: () => Date } = {}) {
  const url = testDatabaseUrl();
  const { db, close } = connect(url);
  // No cron or maintenance timers: a test runs jobs explicitly with `drainJobs()`.
  const jobs = new PgBoss({ connectionString: url, schedule: false, supervise: false });
  const pipeline = createPipeline(db, { exportDirectory, http, jobs, llm, assessment: { now } });

  beforeAll(async () => {
    await jobs.start();
    await pipeline.startWorkers();
  });
  beforeEach(async () => {
    await db.execute(sql`TRUNCATE incident, incident_publication, publication_assessment, llm_spend, urban_area, publication, feed, source`);
    await jobs.deleteAllJobs();
  });
  afterAll(async () => {
    await jobs.stop({ graceful: false });
    await close();
  });

  return Object.assign(pipeline, { jobs });
}
