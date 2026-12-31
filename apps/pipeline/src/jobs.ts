import { createHash } from "node:crypto";
import { TIME_ZONE } from "@habitat/shared";
import type { PgBoss, QueuePolicy } from "pg-boss";
import type { PublicationLead, StoredPublication } from "./publications/index.ts";
import type { FeedState, PublicationQueue } from "./sources/index.ts";

/** Each pipeline stage is a pg-boss queue. */
export const SCAN_FEED = "scan-feed";
export const STORE_PUBLICATION = "store-publication";
export const ASSESS_PUBLICATION = "assess-publication";
/** Sweeps the Publications still unassessed: those deferred by the budget or whose job gave up. */
export const ASSESS_PENDING = "assess-pending";
/** Geocodes the Incidents not geocoded yet, then asks for their deduplication. */
export const GEOCODE_INCIDENTS = "geocode-incidents";
/** Compares the geocoded Incidents with the earlier ones, merging duplicates. */
export const DEDUPLICATE_INCIDENTS = "deduplicate-incidents";
/** Exports the Incidents and the security Layer, so the map shows what the run changed. */
export const EXPORT_INCIDENTS = "export-incidents";

type AssessPublicationJob = { url: string };

/** Hourly, at minute 20: cheap when there is nothing to do, and it picks up deferred Publications the day budget returns. */
const ASSESS_PENDING_CRON = "20 * * * *";
/** Publications assessed per batch, so a provider with a batch API gets them together. */
const ASSESS_BATCH = 20;

type ScanFeedJob = { feedUrl: string };
/** What a scan job leaves as its output. */
type ScanResult = { reachedEnd: boolean };

/** A schedule key may not hold a URL's `:` or `{}`, so each feed's schedule is keyed by its URL's hash. */
const scheduleKey = (feedUrl: string) => createHash("sha256").update(feedUrl).digest("hex").slice(0, 32);

/**
 * Each queue's pg-boss policy. Scans are `stately` and keyed by feed URL: a feed has at most one scan
 * running and one waiting, so a long ID walk never overlaps the next tick of its cron reading the
 * same mark, and a request for a feed that already has a scan waiting is dropped.
 */
const QUEUE_POLICIES: Record<string, QueuePolicy> = {
  [SCAN_FEED]: "stately",
  [STORE_PUBLICATION]: "standard",
  [ASSESS_PUBLICATION]: "standard",
  // One sweep at a time: two would pick the same Publications.
  [ASSESS_PENDING]: "singleton",
  // Each sweeps every Incident waiting for it, so one at a time; deduplication must also never run
  // twice at once, or two duplicates could each miss the other.
  [GEOCODE_INCIDENTS]: "singleton",
  [DEDUPLICATE_INCIDENTS]: "singleton",
  // One running and one waiting are enough: each writes everything there is, and two must not write the same files at once.
  [EXPORT_INCIDENTS]: "stately",
};

/**
 * Creates the stage queues that do not exist yet. pg-boss cannot change a queue's policy, so a queue
 * created with another one is dropped and created again; that loses its waiting jobs and schedules,
 * which the crons and `scheduleScans` send again.
 */
export async function prepareQueues(boss: PgBoss) {
  for (const [name, policy] of Object.entries(QUEUE_POLICIES)) {
    const queue = await boss.getQueue(name);
    if (queue && (queue.policy ?? "standard") === policy) continue;
    if (queue) await boss.deleteQueue(name);
    await boss.createQueue(name, { policy });
  }
}

/**
 * How a Publication's page is asked for again: over a couple of hours, growing from 30 seconds apart. The
 * feed's mark has already moved past it, so no later scan would recover one given up during an outage.
 */
const STORE_RETRIES = { retryLimit: 8, retryDelay: 30, retryBackoff: true };

/** Discovered Publications wait in the store-publication queue, one job each. */
export function pgBossPublicationQueue(boss: PgBoss): PublicationQueue {
  return {
    async enqueue(publications) {
      if (publications.length > 0) await boss.insert(STORE_PUBLICATION, publications.map((data) => ({ data, ...STORE_RETRIES })));
    },
  };
}

export type Stages = {
  scanFeed: (feedUrl: string) => Promise<ScanResult>;
  storePublication: (lead: PublicationLead) => Promise<StoredPublication>;
  /** Whether a stored Publication is assessed by its own job; if not, it is left to the historical backfill. */
  isCurrent: (url: string) => Promise<boolean>;
  assessPublications: (urls: string[]) => Promise<unknown>;
  assessPending: () => Promise<unknown>;
  /** Each runs its stage over every Incident waiting for it. */
  geocodeIncidents: () => Promise<unknown>;
  deduplicateIncidents: () => Promise<unknown>;
  exportIncidents: () => Promise<unknown>;
};

/** Runs each stage's use case for the jobs of its queue. A Publication that is not current is stored but not assessed. */
export async function startWorkers(boss: PgBoss, stages: Stages) {
  await prepareQueues(boss);
  // Feeds scan side by side, so a long ID walk or a heavy feed does not hold back LT10's 30-minute RSS.
  await boss.work<ScanFeedJob>(SCAN_FEED, { localConcurrency: 4 }, async ([job]) => {
    const { reachedEnd } = await stages.scanFeed(job!.data.feedUrl);
    return { reachedEnd } satisfies ScanResult;
  });
  // Side by side too: a history sitemap queues thousands. The HTTP client still spaces the requests to each host.
  await boss.work<PublicationLead>(STORE_PUBLICATION, { localConcurrency: 4 }, async (jobs) => {
    for (const { data } of jobs) {
      const { stored, url } = await stages.storePublication(data);
      if (stored && (await stages.isCurrent(url))) await boss.send(ASSESS_PUBLICATION, { url } satisfies AssessPublicationJob);
    }
  });
  // The Incidents an assessment stores go on to geocoding, and from there to deduplication.
  await boss.work<AssessPublicationJob>(ASSESS_PUBLICATION, { batchSize: ASSESS_BATCH }, async (jobs) => {
    await stages.assessPublications(jobs.map(({ data }) => data.url));
    await boss.send(GEOCODE_INCIDENTS, {});
  });
  await boss.work(ASSESS_PENDING, async () => {
    await stages.assessPending();
    await boss.send(GEOCODE_INCIDENTS, {});
  });
  await boss.work(GEOCODE_INCIDENTS, async () => {
    await stages.geocodeIncidents();
    await boss.send(DEDUPLICATE_INCIDENTS, {});
  });
  await boss.work(DEDUPLICATE_INCIDENTS, async () => {
    await stages.deduplicateIncidents();
    // A job of its own, so an export that fails is retried without deduplicating again.
    await boss.send(EXPORT_INCIDENTS, {});
  });
  await boss.work(EXPORT_INCIDENTS, async () => {
    await stages.exportIncidents();
  });
}

/** Job states in which an assess-publication job still holds its Publication: waiting, running or about to retry. */
const HOLDING_STATES: ReadonlySet<string> = new Set(["created", "retry", "active"]);
const FIND_PAGE = 1000;

/**
 * The Publications an assess-publication job is waiting to assess, assessing or retrying, so a sweep
 * leaves them to their job instead of paying for them twice. A job that gave up (failed) no longer
 * holds its Publication: the sweep is what picks it up.
 */
export async function publicationsBeingAssessed(boss: PgBoss): Promise<Set<string>> {
  await prepareQueues(boss);
  const urls = new Set<string>();
  let after: string | undefined;
  for (;;) {
    const page = await boss.findJobs<AssessPublicationJob>(ASSESS_PUBLICATION, { limit: FIND_PAGE, ...(after ? { after } : {}) });
    for (const job of page) if (HOLDING_STATES.has(job.state)) urls.add(job.data.url);
    if (page.length < FIND_PAGE) return urls;
    after = page.at(-1)!.id;
  }
}

/** Makes pg-boss's cron sweep the unassessed Publications every hour. */
export async function scheduleAssessmentSweep(boss: PgBoss) {
  await prepareQueues(boss);
  await boss.schedule(ASSESS_PENDING, ASSESS_PENDING_CRON, {}, { tz: TIME_ZONE });
}

/** Asks for a scan of a feed now: the same job its cron sends. Returns `null` when the feed already has a scan waiting. */
export async function requestScan(boss: PgBoss, feedUrl: string): Promise<string | null> {
  await prepareQueues(boss);
  return boss.send(SCAN_FEED, { feedUrl } satisfies ScanFeedJob, { singletonKey: feedUrl });
}

/** How the scan of a feed ended: `stopped_short` when it stopped at its limit and there may be more to read. */
export type FeedScanReport = { feedUrl: string } & ({ outcome: "reached_end" | "stopped_short" } | { outcome: "failed"; error: string });

/**
 * Scans the feeds now, with this process's workers, runs every job that comes out of it, and tells how each scan ended.
 * One already waiting for a feed is the one that counts.
 */
export async function scanNow(boss: PgBoss, feedUrls: string[]) {
  const ids = new Map<string, string | undefined>();
  for (const url of feedUrls) {
    const id = (await requestScan(boss, url)) ?? (await boss.findJobs(SCAN_FEED, { key: url, queued: true }))[0]?.id;
    ids.set(url, id);
  }
  const { processed, failed } = await boss.drain();
  const feeds: FeedScanReport[] = [];
  for (const [feedUrl, id] of ids) {
    const [job] = id ? await boss.findJobs(SCAN_FEED, { id }) : [];
    if (job?.state === "completed") feeds.push({ feedUrl, outcome: (job.output as ScanResult).reachedEnd ? "reached_end" : "stopped_short" });
    else feeds.push({ feedUrl, outcome: "failed", error: (job?.output as { message?: string } | undefined)?.message ?? "the scan did not finish" });
  }
  return { processed, failed, feeds };
}

/**
 * Makes pg-boss's cron send a scan job for each feed on the feed's own schedule, one schedule per
 * feed, and drops the schedules of feeds no longer configured. Schedules are read in Santa Fe's time,
 * so "30 4 * * *" means 04:30 there.
 */
export async function scheduleScans(boss: PgBoss, feeds: FeedState[]) {
  await prepareQueues(boss);
  const configured = new Set(feeds.map((feed) => scheduleKey(feed.url)));
  for (const { key } of await boss.getSchedules(SCAN_FEED)) {
    if (!configured.has(key)) await boss.unschedule(SCAN_FEED, key);
  }
  for (const { url, schedule } of feeds) {
    await boss.schedule(SCAN_FEED, schedule, { feedUrl: url } satisfies ScanFeedJob, {
      key: scheduleKey(url),
      tz: TIME_ZONE,
      singletonKey: url,
    });
  }
}

export async function unscheduleScans(boss: PgBoss) {
  await prepareQueues(boss);
  for (const { key } of await boss.getSchedules(SCAN_FEED)) await boss.unschedule(SCAN_FEED, key);
}

export async function scheduledScans(boss: PgBoss): Promise<{ feedUrl: string; cron: string }[]> {
  await prepareQueues(boss);
  const schedules = await boss.getSchedules(SCAN_FEED);
  return schedules
    .map(({ data, cron }) => ({ feedUrl: (data as ScanFeedJob).feedUrl, cron }))
    .sort((a, b) => a.feedUrl.localeCompare(b.feedUrl));
}
