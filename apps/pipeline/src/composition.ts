import type { Db } from "@habitat/db";
import type { PgBoss } from "pg-boss";
import type { HttpClient } from "./http/http-client.ts";
import {
  type AssessOptions,
  assessPending,
  assessPublications,
  drizzleAssessmentRepository,
  drizzleIncidentRepository,
  drizzleSpendLedger,
  exportIncidents,
  fileExportTarget,
  hasIncidents,
  listExtractedIncidents,
  type LlmStages,
  recordIncident,
} from "./incidents/index.ts";
import {
  pgBossPublicationQueue,
  publicationsBeingAssessed,
  requestScan,
  scheduledScans,
  scheduleAssessmentSweep,
  scheduleScans,
  startWorkers,
  unscheduleScans,
} from "./jobs.ts";
import {
  drizzlePublicationRepository,
  httpPageFetcher,
  listPublications,
  storePublication,
} from "./publications/index.ts";
import {
  drizzleSourceRepository,
  type FeedReaders,
  listFeeds,
  loadSources,
  lt10IdWalkReader,
  rssReader,
  scanFeed,
  sitemapReader,
} from "./sources/index.ts";
import {
  drizzleUrbanAreaRepository,
  exportUrbanArea,
  fileUrbanAreaExportTarget,
  isWithinUrbanArea,
  loadUrbanArea,
} from "./urban-areas/index.ts";

export type PipelineOptions = {
  /** Folder where the static exports are written; resolved on every write. */
  exportDirectory: () => string;
  /** The pipeline's access to the web. */
  http: HttpClient;
  /** pg-boss instance that holds the stage queues; whoever owns it starts and stops it. */
  jobs: PgBoss;
  /** The filter, classifier and extractor adapters: switching provider is switching these. */
  llm: LlmStages;
  /** Monthly model budget and clock, overridable for tests. */
  assessment?: AssessOptions;
};

/** The only place where adapters are injected into the use cases. */
export function createPipeline(db: Db, { exportDirectory, http, jobs, llm, assessment }: PipelineOptions) {
  const urbanAreas = drizzleUrbanAreaRepository(db);
  const incidents = drizzleIncidentRepository(db);
  const sources = drizzleSourceRepository(db);
  const publications = drizzlePublicationRepository(db);
  const assessments = drizzleAssessmentRepository(db);
  const spend = drizzleSpendLedger(db);
  const readers: FeedReaders = {
    rss: rssReader(http),
    sitemap: sitemapReader(http),
    "lt10-id-walk": lt10IdWalkReader(http),
  };

  const feeds = listFeeds(sources);
  const stages = {
    scanFeed: scanFeed(sources, readers, pgBossPublicationQueue(jobs)),
    storePublication: storePublication(publications, httpPageFetcher(http)),
    assessPublications: assessPublications(assessments, spend, llm, assessment),
  };
  // The sweep, and the `assess` command, leave alone the Publications their own job is about to assess.
  const sweep = assessPending(assessments, stages.assessPublications, () => publicationsBeingAssessed(jobs));

  return {
    loadUrbanArea: loadUrbanArea(urbanAreas),
    isWithinUrbanArea: isWithinUrbanArea(urbanAreas),
    recordIncident: recordIncident(incidents),
    hasIncidents: hasIncidents(incidents),
    exportIncidents: exportIncidents(incidents, fileExportTarget(exportDirectory)),
    exportUrbanArea: exportUrbanArea(urbanAreas, fileUrbanAreaExportTarget(exportDirectory)),
    loadSources: loadSources(sources),
    feeds,
    publications: listPublications(publications),
    assessPending: sweep,
    spendByStage: () => spend.byStage(),
    extractedIncidents: listExtractedIncidents(incidents),
    ...stages,
    /** Registers this process as the worker of every stage queue. */
    startWorkers: () => startWorkers(jobs, { ...stages, assessPending: () => sweep() }),
    /** Runs this process's workers until every stage queue is empty. */
    drainJobs: () => jobs.drain(),
    /** Sends a scan job for the feed, as its cron would. */
    requestScan: (feedUrl: string) => requestScan(jobs, feedUrl),
    /** Makes the cron scan every configured feed on its schedule. */
    scheduleScans: async () => scheduleScans(jobs, await feeds()),
    unscheduleScans: () => unscheduleScans(jobs),
    /** Makes the cron sweep the unassessed Publications hourly. */
    scheduleAssessmentSweep: () => scheduleAssessmentSweep(jobs),
    scheduledScans: () => scheduledScans(jobs),
  };
}

export type Pipeline = ReturnType<typeof createPipeline>;
