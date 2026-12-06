import { fileURLToPath } from "node:url";
import { connect, migrate } from "@habitat/db";
import { PgBoss } from "pg-boss";
import { createPipeline } from "./composition.ts";
import { fetchHttpClient } from "./http/http-client.ts";
import { llmStagesFromEnv } from "./incidents/index.ts";
import { GRAN_SANTA_FE_SOURCES } from "./sources/index.ts";
import { GRAN_SANTA_FE } from "./urban-areas/index.ts";

const EXPORT_DIRECTORY = fileURLToPath(new URL("../../web/public/data", import.meta.url));

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is missing (see .env in the repo root).");

const { db, close } = connect(url);
const jobs = new PgBoss(url);
jobs.on("error", (error) => console.error(error));
const pipeline = createPipeline(db, {
  exportDirectory: () => EXPORT_DIRECTORY,
  http: fetchHttpClient(),
  jobs,
  llm: llmStagesFromEnv(),
});

/** Starts pg-boss and this process's stage workers, for the commands that run jobs. */
async function startJobs() {
  await jobs.start();
  await pipeline.startWorkers();
}

/** Resolves on the first Ctrl+C or termination signal. */
const untilStopped = () =>
  new Promise<void>((resolve) => {
    process.once("SIGINT", () => resolve());
    process.once("SIGTERM", () => resolve());
  });

const commands: Record<string, (...args: string[]) => Promise<void>> = {
  migrate: () => migrate(db),
  /**
   * Loads the Gran Santa Fe urban area and its configured Sources and, when there are no Incidents,
   * seeds one in downtown Santa Fe.
   */
  async seed() {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadSources(GRAN_SANTA_FE_SOURCES);
    if (!(await pipeline.hasIncidents())) {
      await pipeline.recordIncident({
        crimeType: "robo_con_arma",
        occurredOn: "2025-09-23",
        coordinates: { longitude: -60.7077, latitude: -31.6403 },
      });
    }
  },
  async export() {
    const { incidents } = await pipeline.exportIncidents(GRAN_SANTA_FE.slug);
    console.log(`Exported ${incidents.length} Incidents of ${GRAN_SANTA_FE.slug} to ${EXPORT_DIRECTORY}`);
  },
  async setup() {
    await commands.migrate!();
    await commands.seed!();
    await commands.export!();
  },
  /** Loads the configured Sources, schedules their periodic scans and works the stage jobs until stopped. */
  async worker() {
    await pipeline.loadSources(GRAN_SANTA_FE_SOURCES);
    await startJobs();
    await pipeline.scheduleScans();
    await pipeline.scheduleAssessmentSweep();
    console.log("Pipeline worker running; Ctrl+C stops it.");
    await untilStopped();
    await jobs.stop({ graceful: true });
  },
  /** Scans one feed, or every configured feed, once and stores what it finds. */
  async scan(feedUrl?: string) {
    await startJobs();
    const feedUrls = feedUrl ? [feedUrl] : (await pipeline.feeds()).map((feed) => feed.url);
    for (const url of feedUrls) await pipeline.requestScan(url);
    const { processed, failed } = await pipeline.drainJobs();
    console.log(`Ran ${processed} jobs, ${failed} failed.`);
    await jobs.stop({ graceful: true });
  },
  /**
   * Runs the LLM stages over up to `limit` Publications still unassessed, oldest first, and prints
   * the outcome and the spend so far. With an `anthropic:<model>:batch` stage this is the way to
   * process a backlog at half price.
   */
  async assess(limit = "50") {
    const { assessed, deferred } = await pipeline.assessPending(Number(limit));
    const count = (outcome: string) => assessed.filter((a) => a.outcome === outcome).length;
    console.log(
      `Assessed ${assessed.length}: ${count("extracted")} with Incidents, ` +
        `${count("discarded")} discarded, ${count("filtered_out")} filtered out.`,
    );
    if (deferred.length > 0) console.log(`${deferred.length} deferred: the month's model budget is spent.`);
    console.table(await pipeline.spendByStage());
  },
};

const [name = "", ...args] = process.argv.slice(2);
const command = commands[name];
try {
  if (!command) throw new Error(`Unknown command "${name}". Options: ${Object.keys(commands).join(", ")}`);
  await command(...args);
} finally {
  await close();
}
