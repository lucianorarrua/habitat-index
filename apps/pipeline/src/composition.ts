import type { Db } from "@habitat/db";
import type { PgBoss } from "pg-boss";
import { type BackfillLock, backfillLock } from "./backfill-lock.ts";
import { UsageError } from "./cli-errors.ts";
import type { HttpClient } from "./http/http-client.ts";
import {
  articleText,
  assessHistory,
  assessPending,
  assessPublications,
  BACKFILL_BUDGET_USD,
  backfillBudget,
  backfillSpendBetween,
  collectIncidents,
  deduplicateIncidents,
  drizzleAssessmentRepository,
  drizzleIncidentRepository,
  drizzlePlacementRepository,
  drizzleSpendLedger,
  exportIncidents,
  fileExportTarget,
  geocodeIncidents,
  type Geocoder,
  rememberingJudge,
  reprocessIncidents,
  type HistoryWindow,
  listExtractedIncidents,
  judgeReserve,
  type PublicationFilter,
  type LlmStages,
  monthlyBudget,
  pendingIncidents,
  resolveIncident,
  settledNone,
  type StageSpend,
  summarizeHistory,
  UnconfirmedBatch,
} from "./incidents/index.ts";
import {
  pgBossPublicationQueue,
  publicationsBeingAssessed,
  requestScan,
  scheduledScans,
  scheduleAssessmentSweep,
  scanNow,
  scheduleScans,
  startWorkers,
  unscheduleScans,
} from "./jobs.ts";
import { analyzeListingsMinimum, analyzeSecurityIndex, drizzleLayerAreaRepository, exportHousingCostLayer, exportSecurityLayer, fileLayerExportTarget, fileListingReader } from "./layers/index.ts";
import {
  drizzlePublicationRepository,
  httpPageFetcher,
  listPublications,
  publishedAtIn,
  storePublication,
} from "./publications/index.ts";
import {
  checkSources,
  drizzleSourceRepository,
  type FeedReaders,
  feedSurveyors,
  listFeeds,
  loadSources,
  lt10IdWalkReader,
  type NotePage,
  noteReader,
  rssReader,
  scanFeed,
  scannedOn,
  sitemapReader,
  type SourceCheckSettings,
} from "./sources/index.ts";
import {
  drizzleCensusRepository,
  drizzleUrbanAreaRepository,
  exportUrbanArea,
  fileUrbanAreaExportTarget,
  isWithinUrbanArea,
  loadCensus,
  loadUrbanArea,
  type UrbanArea,
} from "./urban-areas/index.ts";

export type PipelineOptions = {
  /** Folder where the static exports are written; resolved on every write. */
  exportDirectory: () => string;
  /** The pipeline's access to the web. */
  http: HttpClient;
  /** pg-boss instance that holds the stage queues; whoever owns it starts and stops it. */
  jobs: PgBoss;
  /** The filter, classifier, extractor and duplicate judge adapters: switching provider is switching these. */
  llm: LlmStages;
  /** The geocoders, tried in order until one resolves a place (see `geocodersFor`); read when some place is to be located. */
  geocoders: () => Geocoder[];
  /**
   * The configured urban area: what belongs to each of its cities, for the localities that Publications name, how
   * its indexes are computed, and its slug, which the worker exports.
   */
  urbanArea: Pick<UrbanArea, "slug" | "cities" | "securityIndex" | "housingCost">;
  /** Monthly model budget, and the clock that every budget, the scans and the export read, overridable for tests. */
  assessment?: { monthlyBudgetUsd?: number; now?: () => Date };
  /** The history the backfill covers, apart from the jobs and the monthly budget; without it, every Publication is current. */
  history?: HistoryWindow;
  /** What the backfill may spend in all, over every run; read when it runs. */
  backfillBudgetUsd?: () => number;
  /** What keeps the backfill to one run at a time; given when the `llm` stages check it before they pay. */
  lock?: BackfillLock;
};

/** One run of the backfill, over the whole history unless told otherwise. */
export type BackfillRun = {
  /** Only what was published from this ISO 8601 time on; the rest keeps waiting. */
  since?: string;
  /** The most Publications to assess. */
  limit?: number;
  /** Hears how many are assessed so far. */
  onRound?: (assessed: number) => void;
  /** Hears what this run's calls used, also when something stops it. */
  onUsed?: (stages: StageSpend[]) => void;
};

/** What the pipeline reads in a page: `articleText` puts the headline first, unless it is given another. */
function readPage(html: string): NotePage {
  const body = articleText(html, "");
  const text = articleText(html, null);
  return { headline: text.slice(0, text.length - body.length).trim(), body, publishedAt: publishedAtIn(html) };
}

/** The check of the Sources, apart from the pipeline: it takes no database, so it cannot write, and only a filter, which the entry point chooses. */
export function createSourceCheck({ http, filter, settings, now }: { http: HttpClient; filter: PublicationFilter; settings: SourceCheckSettings; now?: () => Date }) {
  const pages = httpPageFetcher(http);
  return checkSources({
    surveyors: feedSurveyors(http),
    notes: noteReader(async (url) => (await pages.fetch(url)).content, readPage),
    async looksLikeCrime(headlines) {
      const { answers } = await filter.filter(headlines.map((title) => ({ url: "", title, text: "", publishedOn: "" })));
      return answers.map((answer) => "passes" in answer && answer.passes);
    },
    settings,
    now,
  });
}

/** The pipeline, with its adapters injected into the use cases: this file is the only place that does it. */
export function createPipeline(db: Db, { exportDirectory, http, jobs, llm, geocoders, urbanArea, assessment, history, backfillBudgetUsd = () => BACKFILL_BUDGET_USD, lock = backfillLock(db) }: PipelineOptions) {
  const { cities } = urbanArea;
  const urbanAreas = drizzleUrbanAreaRepository(db);
  const census = drizzleCensusRepository(db);
  const incidents = drizzleIncidentRepository(db);
  const sources = drizzleSourceRepository(db);
  const publications = drizzlePublicationRepository(db);
  const assessments = drizzleAssessmentRepository(db);
  const spend = drizzleSpendLedger(db);
  const monthly = monthlyBudget(spend, assessment?.monthlyBudgetUsd, assessment?.now);
  const placements = drizzlePlacementRepository(db);
  const judge = rememberingJudge(db, llm.judge);
  const readers: FeedReaders = {
    rss: rssReader(http),
    sitemap: sitemapReader(http),
    "lt10-id-walk": lt10IdWalkReader(http),
  };

  const feeds = listFeeds(sources);
  const stages = {
    scanFeed: scanFeed(sources, readers, pgBossPublicationQueue(jobs), assessment?.now),
    storePublication: storePublication(publications, httpPageFetcher(http)),
    assessPublications: assessPublications(assessments, monthly, llm),
    geocodeIncidents: (limit?: number) => geocodeIncidents(placements, geocoders())(limit),
    deduplicateIncidents: deduplicateIncidents(placements, judge, monthly, cities),
  };
  const geocodeAll = () => untilDone(stages.geocodeIncidents, settledNone, ["deferred"]);
  const deduplicateAll = () => untilDone(stages.deduplicateIncidents);
  // The sweep, and the `assess` command, leave alone the Publications their own job is about to assess.
  const sweep = assessPending(assessments, stages.assessPublications, () => publicationsBeingAssessed(jobs), history?.until);

  const writeIncidents = exportIncidents(incidents, fileExportTarget(exportDirectory), scannedOn(sources), assessment?.now);
  const layerAreas = drizzleLayerAreaRepository(db);
  const layerTarget = fileLayerExportTarget(exportDirectory);
  /**
   * Exports the Incidents and, from that same set and with its date, the security Layer: no caller can leave the
   * Layer behind. The Incidents are written even when the Layer cannot be.
   */
  const exportIncidentsAndLayer = async (slug: string) => {
    const exported = await writeIncidents(slug);
    const securityLayer = await exportSecurityLayer(layerAreas, layerTarget, urbanArea.securityIndex)(exported);
    return { ...exported, securityLayer };
  };

  /** Exports the housing cost Layer from a file of listings. It does not read the Incidents nor touch their files. */
  const exportHousingCost = (slug: string, listingsFile: string) =>
    exportHousingCostLayer(layerAreas, layerTarget, urbanArea.housingCost, assessment?.now)(slug, fileListingReader(listingsFile));

  /** Measures which minimum of listings gives stable prices, over the listings that Layer would count. It writes nothing. */
  const analyzeMinimum = (slug: string, listingsFile: string) =>
    analyzeListingsMinimum(layerAreas, urbanArea.housingCost, assessment?.now)(slug, fileListingReader(listingsFile));

  /** Measures the index over the Incidents an export would write now. It writes nothing, in the database or in files. */
  const analyzeIndex = async (slug: string, options?: { radiusMeters?: number }) => {
    const collected = await collectIncidents(incidents, scannedOn(sources), assessment?.now)(slug);
    return analyzeSecurityIndex(layerAreas, urbanArea.securityIndex)(collected, options);
  };

  const requireHistory = () => {
    if (!history) throw new Error("No history window is configured, so there is nothing to backfill.");
    return history;
  };
  const backfillUpTo = (limitUsd: number) => backfillBudget(spend, limitUsd, assessment?.now);

  return {
    loadUrbanArea: loadUrbanArea(urbanAreas),
    loadCensus: loadCensus(census),
    isWithinUrbanArea: isWithinUrbanArea(urbanAreas),
    exportIncidentsAndLayer,
    exportHousingCostLayer: exportHousingCost,
    analyzeListingsMinimum: analyzeMinimum,
    analyzeSecurityIndex: analyzeIndex,
    exportUrbanArea: exportUrbanArea(urbanAreas, fileUrbanAreaExportTarget(exportDirectory)),
    loadSources: loadSources(sources),
    feeds,
    publications: listPublications(publications),
    assessPending: sweep,
    /** How many current Publications the model has not assessed yet: what the map still lacks. */
    countPendingPublications: () => assessments.countPending(history?.until),
    spendByStage: () => spend.byStage(),
    extractedIncidents: listExtractedIncidents(incidents),
    /** Geocodes, then deduplicates, every Incident waiting for those stages, as their jobs would. */
    placeIncidents: async () => ({
      geocoding: await geocodeAll(),
      deduplication: await deduplicateAll(),
    }),
    /**
     * Assesses the history's Publications, then geocodes and deduplicates every Incident waiting, all on the
     * backfill's own budget. Placing them after the last round compares them in the order they were
     * reported, though the rounds go from the newest to the oldest. First it settles the batches an
     * interrupted run left open, since only then is what remains of the budget known; what they cost is not
     * this run's.
     */
    backfill: ({ since, limit, onRound, onUsed = () => {} }: BackfillRun = {}) =>
      lock.run(async () => {
        const whole = requireHistory();
        const window = since && Date.parse(since) > Date.parse(whole.since) ? { ...whole, since } : whole;
        const budgetUsd = backfillBudgetUsd();
        await llm.batches?.settleOpen();
        const before = await spend.byStage();
        const tellUsed = async () => onUsed(backfillSpendBetween(before, await spend.byStage()));
        try {
          const assess = assessPublications(assessments, backfillUpTo(budgetUsd - judgeReserve(budgetUsd)), llm);
          const assessment = await assessHistory(assessments, assess, window)(onRound, limit);
          const geocoding = await geocodeAll();
          const deduplication = await untilDone(deduplicateIncidents(placements, judge, backfillUpTo(budgetUsd), cities));
          await tellUsed();
          return { ...assessment, geocoding, deduplication };
        } catch (error) {
          // What stopped the run matters more than not being able to tell what it used.
          await tellUsed().catch(() => {});
          throw error;
        }
      }),
    /** Settles a batch the provider never confirmed, as the operator found it: its id, or `null` when it was never created. */
    resolveBatch: (batchId: string | null) =>
      lock.run(async () => {
        try {
          await llm.batches?.resolve(batchId);
        } catch (error) {
          throw error instanceof UnconfirmedBatch ? new UsageError(error.message, { cause: error }) : error;
        }
      }),
    backfillSummary: () => summarizeHistory(assessments, spend, requireHistory())(),
    pendingIncidents: pendingIncidents(placements),
    resolveIncident: resolveIncident(placements),
    /**
     * Locates and compares again what was already processed, on the monthly budget. Not while a backfill runs: two
     * processes must not deduplicate at once.
     */
    reprocessIncidents: (options?: { apply?: boolean }) => lock.run(() => reprocessIncidents(placements, geocoders(), judge, monthly, cities)(options)),
    ...stages,
    /** Registers this process as the worker of every stage queue. */
    startWorkers: () =>
      startWorkers(jobs, {
        ...stages,
        isCurrent: async (url) => !history || assessments.isCurrent(url, history.until),
        assessPending: () => sweep(),
        geocodeIncidents: geocodeAll,
        deduplicateIncidents: deduplicateAll,
        exportIncidents: () => exportIncidentsAndLayer(urbanArea.slug),
      }),
    /** Runs this process's workers until every stage queue is empty. */
    drainJobs: () => jobs.drain(),
    /** Sends a scan job for the feed, as its cron would. */
    requestScan: (feedUrl: string) => requestScan(jobs, feedUrl),
    /** Scans these feeds, or every configured one, runs every job that comes out, and tells how each scan ended. */
    scanNow: async (feedUrls?: string[]) => scanNow(jobs, feedUrls ?? (await feeds()).map(({ url }) => url)),
    /** Makes the cron scan every configured feed on its schedule. */
    scheduleScans: async () => scheduleScans(jobs, await feeds()),
    unscheduleScans: () => unscheduleScans(jobs),
    /** Makes the cron sweep the unassessed Publications hourly. */
    scheduleAssessmentSweep: () => scheduleAssessmentSweep(jobs),
    scheduledScans: () => scheduledScans(jobs),
  };
}

export type Pipeline = ReturnType<typeof createPipeline>;

const countedNone = (summary: Record<string, number>) => Object.values(summary).every((count) => count === 0);

/**
 * Runs a stage that takes a batch at a time until a run settles nothing (by default, counts nothing),
 * adding up its summaries. The counts named in `stillWaiting` are of what a run left for later: the next
 * run counts it again, so the last one's stands instead of the sum.
 */
async function untilDone<S extends Record<string, number>>(
  stage: () => Promise<S>,
  settledNothing: (summary: S) => boolean = countedNone,
  stillWaiting: (keyof S)[] = [],
): Promise<S> {
  let total: S | undefined;
  for (;;) {
    const summary = await stage();
    const add = ([key, count]: [string, number]) => [key, stillWaiting.includes(key) ? summary[key]! : count + summary[key]!];
    total = total ? (Object.fromEntries(Object.entries(total).map(add)) as S) : summary;
    if (settledNothing(summary)) return total;
  }
}
