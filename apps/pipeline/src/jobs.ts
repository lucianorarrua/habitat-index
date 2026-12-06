import { createHash } from "node:crypto";
import type { PgBoss, QueuePolicy } from "pg-boss";
import type { PublicationLead } from "./publications/index.ts";
import type { FeedState, PublicationQueue } from "./sources/index.ts";

/** Each pipeline stage is a pg-boss queue. */
export const SCAN_FEED = "scan-feed";
export const STORE_PUBLICATION = "store-publication";

type ScanFeedJob = { feedUrl: string };

/** Feed schedules are read in Santa Fe's time, so "30 4 * * *" means 04:30 there. */
const TIME_ZONE = "America/Argentina/Buenos_Aires";

/** A schedule key may not hold a URL's `:` or `{}`, so each feed's schedule is keyed by its URL's hash. */
const scheduleKey = (feedUrl: string) => createHash("sha256").update(feedUrl).digest("hex").slice(0, 32);

/**
 * Each queue's pg-boss policy. Scans are `stately` and keyed by feed URL: a feed has at most one scan
 * running and one waiting, so a long ID walk never overlaps the next tick of its cron reading the
 * same mark, and a request for a feed that already has a scan waiting is dropped.
 */
const QUEUE_POLICIES: Record<string, QueuePolicy> = { [SCAN_FEED]: "stately", [STORE_PUBLICATION]: "standard" };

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

/** Discovered Publications wait in the store-publication queue, one job each. */
export function pgBossPublicationQueue(boss: PgBoss): PublicationQueue {
  return {
    async enqueue(publications) {
      if (publications.length > 0) await boss.insert(STORE_PUBLICATION, publications.map((data) => ({ data })));
    },
  };
}

export type Stages = {
  scanFeed: (feedUrl: string) => Promise<unknown>;
  storePublication: (lead: PublicationLead) => Promise<unknown>;
};

/** Runs each stage's use case for the jobs of its queue. */
export async function startWorkers(boss: PgBoss, stages: Stages) {
  await prepareQueues(boss);
  // Feeds scan side by side, so a long ID walk or a heavy feed does not hold back LT10's 30-minute RSS.
  await boss.work<ScanFeedJob>(SCAN_FEED, { localConcurrency: 4 }, async (jobs) => {
    for (const { data } of jobs) await stages.scanFeed(data.feedUrl);
  });
  await boss.work<PublicationLead>(STORE_PUBLICATION, async (jobs) => {
    for (const { data } of jobs) await stages.storePublication(data);
  });
}

/** Asks for a scan of a feed now: the same job its cron sends. Returns `null` when the feed already has a scan waiting. */
export async function requestScan(boss: PgBoss, feedUrl: string): Promise<string | null> {
  await prepareQueues(boss);
  return boss.send(SCAN_FEED, { feedUrl } satisfies ScanFeedJob, { singletonKey: feedUrl });
}

/**
 * Makes pg-boss's cron send a scan job for each feed on the feed's own schedule, one schedule per
 * feed, and drops the schedules of feeds no longer configured.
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
