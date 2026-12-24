import { type Db, schema, sql } from "@habitat/db";
import type { PublicationRepository } from "../domain/ports.ts";
import type { Publication } from "../domain/publication.ts";

const { publications } = schema;

const iso = (timestamp: string) => new Date(timestamp).toISOString();

const toPublication = (row: typeof publications.$inferSelect): Publication => ({
  url: row.url,
  sourceSlug: row.sourceSlug,
  title: row.title,
  publishedAt: row.publishedAt && iso(row.publishedAt),
  content: row.content,
  fetchedAt: iso(row.fetchedAt),
});

const isUnder = (url: string) => sql`(${publications.url} = ${url} OR ${publications.discoveredUrl} = ${url})`;

export function drizzlePublicationRepository(db: Db): PublicationRepository {
  return {
    async isKnown(url) {
      const rows = await db
        .select({ id: publications.id })
        .from(publications)
        .where(isUnder(url))
        .limit(1);
      return rows.length > 0;
    },

    async save(publication) {
      const rows = await db
        .insert(publications)
        .values(publication)
        .onConflictDoNothing({ target: publications.url })
        .returning({ id: publications.id });
      return rows.length > 0;
    },

    async sightAgain(url, { publishedAt, fromHistoricalFeed }) {
      await db
        .update(publications)
        .set({ publishedAt, fromHistoricalFeed: sql`${publications.fromHistoricalFeed} AND ${fromHistoricalFeed}` })
        .where(sql`${isUnder(url)} AND ${publications.publishedAt} IS NULL`);
    },

    async list() {
      const rows = await db.select().from(publications).orderBy(publications.publishedAt, publications.url);
      return rows.map(toPublication);
    },
  };
}
