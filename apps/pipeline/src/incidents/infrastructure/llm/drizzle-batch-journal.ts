import { type Db, schema, sql } from "@habitat/db";
import type { BatchJournal } from "./anthropic.ts";

const { llmBatches } = schema;

/** Anthropic keeps a batch's results for 29 days: one older than this is sent again. */
const KEPT_DAYS = 28;

export function drizzleBatchJournal(db: Db): BatchJournal {
  const isFor = (requests: string) => sql`${llmBatches.requestsHash} = ${requests}`;
  return {
    async find(requests) {
      const [row] = await db
        .select({ batchId: llmBatches.batchId, billed: llmBatches.billed })
        .from(llmBatches)
        .where(sql`${isFor(requests)} AND ${llmBatches.sentAt} > now() - make_interval(days => ${KEPT_DAYS}::int)`);
      return row;
    },
    async save(requests, batchId) {
      await db
        .insert(llmBatches)
        .values({ requestsHash: requests, batchId })
        .onConflictDoUpdate({ target: llmBatches.requestsHash, set: { batchId, billed: false, sentAt: sql`now()` } });
    },
    async markBilled(requests) {
      await db.update(llmBatches).set({ billed: true }).where(isFor(requests));
    },
    async forget(requests) {
      await db.delete(llmBatches).where(isFor(requests));
    },
  };
}
