import type { DiscoveredPublication, Feed, FeedScan, FeedState, Source } from "./source.ts";

export interface SourceRepository {
  /**
   * Makes `sources` the configured set: adds and updates them, keeping each kept feed's mark, and
   * drops the feeds no longer configured.
   */
  save(sources: Source[]): Promise<void>;
  feed(url: string): Promise<FeedState | undefined>;
  feeds(): Promise<FeedState[]>;
  markScanned(url: string, scannedUntil: string | null): Promise<void>;
}

/** Reads a feed of a given kind, asking only for what is newer than `scannedUntil`. */
export interface FeedReader<F extends Feed = Feed> {
  read(feed: F, scannedUntil: string | null): Promise<FeedScan>;
}

export type FeedReaders = { [K in Feed["kind"]]: FeedReader<Extract<Feed, { kind: K }>> };

/** Where discovered Publications wait to be stored. */
export interface PublicationQueue {
  enqueue(publications: (DiscoveredPublication & { sourceSlug: string; historical?: boolean })[]): Promise<void>;
}
