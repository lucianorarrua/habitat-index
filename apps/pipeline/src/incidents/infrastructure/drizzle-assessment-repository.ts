import { type Db, schema, sql } from "@habitat/db";
import { TIME_ZONE } from "@habitat/shared";
import type { PublicationText } from "../domain/extraction.ts";
import type { AssessmentRepository, HistoryCounts, HistoryWindow } from "../domain/ports.ts";
import { articleText } from "./html-text.ts";

const { incidents, incidentPublications, publications, publicationAssessments } = schema;

/** Publication days are Santa Fe's: a note published at 23:30 there is that day's, though UTC says the next. */
const columns = {
  url: publications.url,
  title: publications.title,
  content: publications.content,
  publishedOn: sql<string>`to_char(coalesce(${publications.publishedAt}, ${publications.fetchedAt}) AT TIME ZONE ${TIME_ZONE}, 'YYYY-MM-DD')`,
};

type Row = { url: string; title: string | null; content: string; publishedOn: string };

const toText = ({ url, title, content, publishedOn }: Row): PublicationText => ({
  url,
  title,
  text: articleText(content, title),
  publishedOn,
});

const notAssessed = sql`NOT EXISTS (SELECT 1 FROM ${publicationAssessments} WHERE ${publicationAssessments.publicationId} = ${publications.id})`;

/** The one rule for what is current; see `isCurrent` in the port. */
const currentFrom = (from: string) =>
  sql`CASE WHEN ${publications.publishedAt} IS NULL THEN NOT ${publications.fromHistoricalFeed} ELSE ${publications.publishedAt} >= ${from}::timestamptz END`;

/** A Publication nothing dates, which may be from any time of the history. */
const undated = sql`${publications.publishedAt} IS NULL AND ${publications.fromHistoricalFeed}`;

const inWindow = ({ since, until }: HistoryWindow) =>
  sql`${publications.publishedAt} >= ${since}::timestamptz AND ${publications.publishedAt} < ${until}::timestamptz`;

export function drizzleAssessmentRepository(db: Db): AssessmentRepository {
  return {
    async unassessed(urls) {
      if (urls.length === 0) return [];
      const rows = await db
        .select(columns)
        .from(publications)
        .where(sql`${publications.url} IN ${urls} AND ${notAssessed}`);
      const byUrl = new Map(rows.map((row) => [row.url, row]));
      return urls.flatMap((url) => {
        const row = byUrl.get(url);
        return row ? [toText(row)] : [];
      });
    },

    async pending(limit, excluding = new Set(), from) {
      const conditions = [notAssessed];
      if (excluding.size > 0) conditions.push(sql`${publications.url} NOT IN ${[...excluding]}`);
      if (from) conditions.push(currentFrom(from));
      const rows = await db
        .select(columns)
        .from(publications)
        .where(sql.join(conditions, sql` AND `))
        .orderBy(sql`coalesce(${publications.publishedAt}, ${publications.fetchedAt})`, publications.url)
        .limit(limit);
      return rows.map(toText);
    },

    async countPending(from) {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(publications)
        .where(from ? sql`${notAssessed} AND ${currentFrom(from)}` : notAssessed);
      return row?.count ?? 0;
    },

    async isCurrent(url, from) {
      const rows = await db.select({ id: publications.id }).from(publications).where(sql`${publications.url} = ${url} AND ${currentFrom(from)}`);
      return rows.length > 0;
    },

    async pendingHistory(window, limit) {
      const rows = await db
        .select({ url: publications.url })
        .from(publications)
        .where(sql`${notAssessed} AND ${inWindow(window)}`)
        .orderBy(sql`${publications.publishedAt} DESC`, publications.url)
        .limit(limit);
      return rows.map(({ url }) => url);
    },

    async countPendingHistory(window) {
      const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(publications).where(sql`${notAssessed} AND ${inWindow(window)}`);
      return row?.count ?? 0;
    },

    async summarizeHistory(window) {
      const outcomes = (...names: string[]) => sql`count(DISTINCT ${publications.id}) FILTER (WHERE ${publicationAssessments.outcome} IN ${names})::int`;
      const incidentsThatAre = (status: string) => sql`count(DISTINCT ${incidents.id}) FILTER (WHERE ${incidents.status} = ${status})::int`;
      // GROUPING SETS gives the total too, where an Incident several Sources report counts once.
      const rows = await db.execute<HistoryCounts>(sql`
        SELECT
          coalesce(${publications.sourceSlug}, 'total') AS source,
          count(DISTINCT ${publications.id}) FILTER (WHERE ${inWindow(window)})::int AS publications,
          count(DISTINCT ${publications.id}) FILTER (WHERE ${inWindow(window)} AND ${publicationAssessments.outcome} IS NULL)::int AS waiting,
          ${outcomes("filtered_out", "discarded")} AS discarded,
          ${outcomes("failed")} AS failed,
          count(DISTINCT ${publications.id}) FILTER (WHERE ${undated})::int AS undated,
          ${incidentsThatAre("confirmed")} AS confirmed,
          ${incidentsThatAre("pending_review")} AS pending,
          ${incidentsThatAre("dismissed")} AS dismissed
        FROM ${publications}
        LEFT JOIN ${publicationAssessments} ON ${publicationAssessments.publicationId} = ${publications.id}
        LEFT JOIN ${incidentPublications} ON ${incidentPublications.publicationId} = ${publications.id}
        LEFT JOIN ${incidents} ON ${incidents.id} = ${incidentPublications.incidentId}
        WHERE (${inWindow(window)}) OR (${undated})
        GROUP BY GROUPING SETS ((${publications.sourceSlug}), ())
        ORDER BY GROUPING(${publications.sourceSlug}), ${publications.sourceSlug}`);
      const counts = rows.map((row) => ({ ...row }));
      return { sources: counts.slice(0, -1), total: counts.at(-1)! };
    },

    async save(url, assessment) {
      await db.transaction(async (tx) => {
        const [publication] = await tx.select({ id: publications.id }).from(publications).where(sql`${publications.url} = ${url}`);
        if (!publication) throw new Error(`No Publication is stored under ${url}.`);
        const inserted = await tx
          .insert(publicationAssessments)
          .values({
            publicationId: publication.id,
            outcome: assessment.outcome,
            discardReason: assessment.outcome === "discarded" ? assessment.discardReason : null,
            failure: assessment.outcome === "failed" ? assessment.failure : null,
            provenance: assessment.provenance,
          })
          .onConflictDoNothing()
          .returning({ id: publicationAssessments.publicationId });
        // Assessed meanwhile by another worker: its Incidents are already there.
        if (inserted.length === 0 || assessment.outcome !== "extracted") return;
        const rows = await tx
          .insert(incidents)
          .values(assessment.incidents.map((incident) => ({ ...incident, provenance: assessment.provenance })))
          .returning({ id: incidents.id });
        await tx.insert(incidentPublications).values(rows.map(({ id }) => ({ incidentId: id, publicationId: publication.id })));
      });
    },
  };
}
