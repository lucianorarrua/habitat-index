import type { FeedReaders, PublicationQueue, SourceRepository } from "../domain/ports.ts";
import type { FeedScan, FeedState, Source } from "../domain/source.ts";

/** Registers the configured Sources and their feeds; loading them again keeps each feed's mark. */
export const loadSources = (repo: SourceRepository) => (sources: Source[]) => repo.save(sources);

export const listFeeds = (repo: SourceRepository) => () => repo.feeds();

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
 * Scans a feed from its mark: queues every Publication it reports as new and then advances the mark,
 * so a failure while queueing leaves the feed to be scanned again from the same point.
 */
export const scanFeed =
  (repo: SourceRepository, readers: FeedReaders, queue: PublicationQueue) =>
  async (url: string): Promise<{ discovered: number; scannedUntil: string | null }> => {
    const feed = await repo.feed(url);
    if (!feed) throw new FeedNotConfigured(`No feed with URL ${url} is configured.`);
    const { discovered, scannedUntil } = await read(readers, feed);
    await queue.enqueue(discovered.map((publication) => ({ ...publication, sourceSlug: feed.sourceSlug, historical: feed.historical })));
    if (scannedUntil !== feed.scannedUntil) await repo.markScanned(url, scannedUntil);
    return { discovered: discovered.length, scannedUntil };
  };
