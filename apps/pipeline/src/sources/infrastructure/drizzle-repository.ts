import { type Db, schema, sql } from "@habitat/db";
import type { SourceRepository } from "../domain/ports.ts";
import type { Feed, FeedState } from "../domain/source.ts";

const { feeds, sources } = schema;

const toFeedState = (row: typeof feeds.$inferSelect): FeedState =>
  // The options column holds what `save` split off the configured feed, so joining them back
  // rebuilds it as it was configured.
  ({
    ...row.options,
    kind: row.kind,
    url: row.url,
    schedule: row.schedule,
    sourceSlug: row.sourceSlug,
    scannedUntil: row.scannedUntil,
    lastScannedAt: row.lastScannedAt && new Date(row.lastScannedAt).toISOString(),
  }) as FeedState;

export function drizzleSourceRepository(db: Db): SourceRepository {
  return {
    async save(configured) {
      const urls = configured.flatMap((source) => source.feeds.map((feed) => feed.url));
      await db.transaction(async (tx) => {
        // A feed left out of the configuration stops being scanned; its Publications stay.
        await tx.delete(feeds).where(urls.length > 0 ? sql`${feeds.url} NOT IN ${urls}` : sql`true`);
        for (const { slug, name, type, feeds: sourceFeeds } of configured) {
          await tx
            .insert(sources)
            .values({ slug, name, type })
            .onConflictDoUpdate({ target: sources.slug, set: { name, type } });
          for (const feed of sourceFeeds) {
            const { kind, url, schedule, ...options }: Feed = feed;
            await tx
              .insert(feeds)
              .values({ url, sourceSlug: slug, kind, schedule, options })
              .onConflictDoUpdate({ target: feeds.url, set: { sourceSlug: slug, kind, schedule, options } });
          }
        }
      });
    },

    async feed(url) {
      const [row] = await db.select().from(feeds).where(sql`${feeds.url} = ${url}`);
      return row && toFeedState(row);
    },

    async feeds() {
      const rows = await db.select().from(feeds).orderBy(feeds.sourceSlug, feeds.url);
      return rows.map(toFeedState);
    },

    async markScanned(url, scannedUntil, startedAt) {
      await db
        .update(feeds)
        .set({ scannedUntil, ...(startedAt !== null && { lastScannedAt: startedAt }) })
        .where(sql`${feeds.url} = ${url}`);
    },
  };
}
