import { dayOf } from "@habitat/shared";
import type { FeedReaders, PublicationQueue, SourceRepository } from "../domain/ports.ts";
import type { FeedScan, FeedState, Source } from "../domain/source.ts";

/** Registers the configured Sources and their feeds; loading them again keeps each feed's mark and date. */
export const loadSources = (repo: SourceRepository) => (sources: Source[]) => repo.save(sources);

export const listFeeds = (repo: SourceRepository) => () => repo.feeds();

/**
 * Up to which day, in Santa Fe, every configured feed was searched: that of the feed scanned longest ago. `null` while
 * any of them has no scan that reached the end, or when there are none.
 */
export const scannedOn = (repo: SourceRepository) => async (): Promise<string | null> => {
  const feeds = await repo.feeds();
  const scans = feeds.flatMap(({ lastScannedAt }) => lastScannedAt ?? []);
  const [oldest] = scans.toSorted();
  return oldest !== undefined && scans.length === feeds.length ? dayOf(oldest) : null;
};

export class FeedNotConfigured extends Error {}

function read(readers: FeedReaders, feed: FeedState): Promise<FeedScan> {
  switch (feed.kind) {
    case "rss":
      return readers.rss.read(feed, feed.scannedUntil);
    case "sitemap":
      return readers.sitemap.read(feed, feed.scannedUntil);
    case "lt10-id-walk":
      return readers["lt10-id-walk"].read(feed, feed.scannedUntil);
  }
}

/**
 * Scans a feed from its mark: queues every Publication it reports as new and then advances the mark
 * and the date, so a failure while reading or queueing leaves the feed to be scanned again from the same point. A scan
 * that stops at its limit advances the mark but not the date: the Publications after it are still to be found.
 */
export const scanFeed =
  (repo: SourceRepository, readers: FeedReaders, queue: PublicationQueue, now: () => Date = () => new Date()) =>
  async (url: string): Promise<{ discovered: number; scannedUntil: string | null; reachedEnd: boolean }> => {
    const feed = await repo.feed(url);
    if (!feed) throw new FeedNotConfigured(`No feed with URL ${url} is configured.`);
    // The start, not the end: what comes out during the scan may be missed.
    const startedAt = now().toISOString();
    const { discovered, scannedUntil, reachedEnd } = await read(readers, feed);
    await queue.enqueue(discovered.map((publication) => ({ ...publication, sourceSlug: feed.sourceSlug, historical: feed.historical })));
    await repo.markScanned(url, scannedUntil, reachedEnd ? startedAt : null);
    return { discovered: discovered.length, scannedUntil, reachedEnd };
  };
