import { tmpdir } from "node:os";
import { connect, sql } from "@habitat/db";
import { afterAll, beforeEach } from "vitest";
import { createPipeline, type PipelineOptions } from "../src/composition.ts";
import { testDatabaseUrl } from "./env.ts";

/**
 * Use-case harness: the pipeline wired with its real adapters against PostGIS, with an empty
 * database before each test.
 */
export function usePipeline({ exportDirectory = tmpdir }: { exportDirectory?: () => string } = {}) {
  const { db, close } = connect(testDatabaseUrl());
  const options: PipelineOptions = { exportDirectory };
  const pipeline = createPipeline(db, options);

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE incident, urban_area`);
  });
  afterAll(close);

  return pipeline;
}
