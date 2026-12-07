import { type Db, schema, sql } from "@habitat/db";
import { TIME_ZONE } from "@habitat/shared";
import type { PublicationText } from "../domain/extraction.ts";
import type { AssessmentRepository } from "../domain/ports.ts";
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

    async pending(limit, excluding = new Set()) {
      const rows = await db
        .select(columns)
        .from(publications)
        .where(excluding.size === 0 ? notAssessed : sql`${notAssessed} AND ${publications.url} NOT IN ${[...excluding]}`)
        .orderBy(sql`coalesce(${publications.publishedAt}, ${publications.fetchedAt})`, publications.url)
        .limit(limit);
      return rows.map(toText);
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
