import { type Db, schema, sql } from "@habitat/db";
import type { BudgetName, SpendStage } from "../../domain/ports.ts";
import { drizzleSpendLedger } from "../drizzle-spend-ledger.ts";
import type { BatchJournal } from "./message-batches.ts";

const { llmBatches, llmBatchRequests } = schema;

/** Anthropic keeps a batch's results for 29 days: a request sent before this is sent again. */
const KEPT_DAYS = 28;

/** The batch was created, and paid for, but nothing says what for, so its cost would go missing. */
const unrecorded = (batchId: string) =>
  new Error(`The Message Batch ${batchId} is not written down any more, so what it costs is not recorded: look it up in the Claude Console.`);

/** Remembers the batches in the database, and records their cost there against `budget`, the one they are sent on. */
export function drizzleBatchJournal(db: Db, budget: BudgetName): BatchJournal {
  const isIntent = (id: string) => sql`${llmBatches.id} = ${id}`;
  const carriedByIntent = sql`${llmBatchRequests.llmBatchId} = ${llmBatches.id}`;
  return {
    async find(requests) {
      if (requests.length === 0) return new Map();
      const rows = await db
        .select({ request: llmBatchRequests.requestHash, batchId: sql<string>`${llmBatches.batchId}` })
        .from(llmBatchRequests)
        .innerJoin(llmBatches, carriedByIntent)
        .where(
          sql`${llmBatchRequests.requestHash} IN ${requests} AND ${llmBatches.batchId} IS NOT NULL
            AND ${llmBatches.sentAt} > now() - make_interval(days => ${KEPT_DAYS}::int)`,
        );
      return new Map(rows.map(({ request, batchId }) => [request, batchId]));
    },

    open: (requests, { stage, model }) =>
      db.transaction(async (tx) => {
        const [intent] = await tx.insert(llmBatches).values({ stage, model, budget }).returning({ id: llmBatches.id });
        const llmBatchId = intent!.id;
        await tx
          .insert(llmBatchRequests)
          .values(requests.map((requestHash) => ({ requestHash, llmBatchId })))
          .onConflictDoUpdate({ target: llmBatchRequests.requestHash, set: { llmBatchId } });
        return llmBatchId;
      }),

    async confirm(intent, batchId) {
      const confirmed = await db
        .update(llmBatches)
        .set({ batchId })
        .where(sql`${isIntent(intent)} AND (${llmBatches.batchId} IS NULL OR ${llmBatches.batchId} = ${batchId})`)
        .returning({ id: llmBatches.id });
      if (confirmed.length === 0) throw unrecorded(batchId);
    },

    async cancel(intent) {
      const cancelled = await db
        .delete(llmBatches)
        .where(sql`${isIntent(intent)} AND ${llmBatches.batchId} IS NULL`)
        .returning({ id: llmBatches.id });
      if (cancelled.length === 0) throw new Error("The Message Batch to cancel is not unconfirmed any more: something else settled it meanwhile.");
    },

    async unconfirmed() {
      const [intent] = await db.select().from(llmBatches).where(sql`${llmBatches.batchId} IS NULL`).orderBy(llmBatches.sentAt).limit(1);
      if (!intent) return undefined;
      const rows = await db.select().from(llmBatchRequests).where(sql`${llmBatchRequests.llmBatchId} = ${intent.id}`);
      return {
        id: intent.id,
        stage: intent.stage as SpendStage,
        model: intent.model,
        requests: rows.map(({ requestHash }) => requestHash),
        sentAt: new Date(intent.sentAt),
      };
    },

    async known(batchIds) {
      if (batchIds.length === 0) return new Set();
      const rows = await db.select({ batchId: llmBatches.batchId }).from(llmBatches).where(sql`${llmBatches.batchId} IN ${batchIds}`);
      return new Set(rows.map(({ batchId }) => batchId!));
    },

    unbilled: () =>
      db
        .select({ batchId: sql<string>`${llmBatches.batchId}`, model: llmBatches.model })
        .from(llmBatches)
        .where(sql`${llmBatches.batchId} IS NOT NULL AND NOT ${llmBatches.billed}`)
        .orderBy(llmBatches.sentAt),

    // One transaction: a cut leaves the batch unbilled and its cost unrecorded, or neither.
    settle: (batchId, usage, answered) =>
      db.transaction(async (tx) => {
        const [unbilled] = await tx
          .update(llmBatches)
          .set({ billed: true })
          .where(sql`${llmBatches.batchId} = ${batchId} AND NOT ${llmBatches.billed}`)
          .returning({ stage: llmBatches.stage, budget: llmBatches.budget });
        if (unbilled) await drizzleSpendLedger(tx).record(unbilled.stage as SpendStage, usage, new Date(), unbilled.budget as BudgetName);
        else if ((await tx.select({ id: llmBatches.id }).from(llmBatches).where(sql`${llmBatches.batchId} = ${batchId}`)).length === 0) throw unrecorded(batchId);
        const ofBatch = sql`${llmBatchRequests.llmBatchId} IN (SELECT ${llmBatches.id} FROM ${llmBatches} WHERE ${llmBatches.batchId} = ${batchId})`;
        await tx.delete(llmBatchRequests).where(answered.length > 0 ? sql`${ofBatch} AND ${llmBatchRequests.requestHash} NOT IN ${answered}` : ofBatch);
        return [];
      }),
  };
}
