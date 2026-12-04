import { tmpdir } from "node:os";
import { connect, sql } from "@habitat/db";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { createPipeline } from "../src/composition.ts";
import type { HttpClient } from "../src/http/http-client.ts";
import { testDatabaseUrl } from "./env.ts";
import { fakeHttp } from "./fake-http.ts";

/**
 * Use-case harness: the pipeline wired with its real adapters against PostGIS, including the pg-boss
 * job queues, with an empty database before each test. Only the web is fake: tests pass a fake
 * `http` that serves recorded or hand-written responses.
 */
export function usePipeline({
  exportDirectory = tmpdir,
  http = fakeHttp().client,
}: { exportDirectory?: () => string; http?: HttpClient } = {}) {
  const url = testDatabaseUrl();
  const { db, close } = connect(url);
  // No cron or maintenance timers: a test runs jobs explicitly with `drainJobs()`.
  const jobs = new PgBoss({ connectionString: url, schedule: false, supervise: false });
  const pipeline = createPipeline(db, { exportDirectory, http, jobs });

  beforeAll(async () => {
    await jobs.start();
    await pipeline.startWorkers();
  });
  beforeEach(async () => {
    await db.execute(sql`TRUNCATE incident, urban_area, publication, feed, source`);
    await jobs.deleteAllJobs();
  });
  afterAll(async () => {
    await jobs.stop({ graceful: false });
    await close();
  });

  return pipeline;
}
