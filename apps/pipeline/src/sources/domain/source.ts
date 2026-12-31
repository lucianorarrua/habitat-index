/** The section of the notes that a site publishes right under its root, such as `/a-headline-n123.html`. */
export const NO_SECTION = "";

/** Whether a feed that only keeps `sections` keeps a note of this one; without `sections`, it keeps all it can place. */
export const keepsSection = (sections: string[] | undefined, section: string | undefined) => section !== undefined && (!sections || sections.includes(section));

/** What kind of origin a Source is. */
export type SourceType = "newspaper" | "portal" | "radio";

/** A generic RSS 2.0 feed; `since` is where the first scan starts, for a feed that returns its whole archive. */
export type RssFeed = { kind: "rss"; url: string; schedule: string; since?: string };

/**
 * A generic sitemap, or a sitemap index whose sitemaps it follows. `sections` keeps only the URLs
 * whose first path segment is one of them (`/policiales/...`) and, with `NO_SECTION`, the ones right
 * under the site's root, so no page is fetched just to discard
 * it; `since` is where the first scan starts. It is required, so a new sitemap never downloads a
 * site's whole history by omission.
 */
export type SitemapFeed = { kind: "sitemap"; url: string; schedule: string; sections?: string[]; since: string };

/**
 * LT10's notes walked by sequential ID, for the history its sitemap and RSS do not reach. `url` is
 * the note URL with an `{id}` placeholder; each scan walks up to `batchSize` IDs after the mark and
 * stops early after `maxMisses` missing IDs in a row, which means it reached the newest note. Only
 * the notes of `sections` are kept.
 */
export type Lt10IdWalkFeed = {
  kind: "lt10-id-walk";
  url: string;
  schedule: string;
  startId: number;
  batchSize: number;
  maxMisses: number;
  sections: string[];
};

/**
 * `historical` marks a feed that lists old Publications too, not just the latest: one it lists with no date
 * may be from any time, so it cannot be taken for a current one.
 */
export type Feed = (RssFeed | SitemapFeed | Lt10IdWalkFeed) & { historical?: boolean };

/**
 * Origin of Publications the platform monitors (Fuente): a newspaper, a portal, a radio... It is
 * read through one or more feeds, each scanned on its own cron `schedule`.
 */
export type Source = { slug: string; name: string; type: SourceType; feeds: Feed[] };

/**
 * A configured feed and how far it has been scanned. `scannedUntil` is opaque outside the feed's
 * reader: a timestamp for RSS and sitemaps, the last ID for an ID walk; `null` before the first scan.
 * `lastScannedAt` is when the last scan that reached the end started, found anything or not; `null` while none has.
 */
export type FeedState = Feed & { sourceSlug: string; scannedUntil: string | null; lastScannedAt: string | null };

/** A Publication as a feed reports it; `content` is set when reading the feed already fetched the page. */
export type DiscoveredPublication = {
  url: string;
  title?: string;
  publishedAt?: string;
  content?: string;
};

/**
 * What a scan found: the new Publications and the feed's mark after it. `reachedEnd` is false when it stopped at its
 * limit and there may be more after the mark, which the next scan goes on from.
 */
export type FeedScan = { discovered: DiscoveredPublication[]; scannedUntil: string | null; reachedEnd: boolean };
