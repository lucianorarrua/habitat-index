import { type Db, schema, sql } from "@habitat/db";
import type { SpendLedger, SpendStage } from "../domain/ports.ts";

const { llmSpend } = schema;

export function drizzleSpendLedger(db: Db): SpendLedger {
  return {
    async record(stage, usage, at) {
      if (usage.length === 0) return;
      const spentAt = at.toISOString();
      await db
        .insert(llmSpend)
        .values(usage.map(({ model, inputTokens, outputTokens, costUsd }) => ({ stage, model, inputTokens, outputTokens, costUsd, spentAt })));
    },

    async byStage() {
      const rows = await db
        .select({
          stage: llmSpend.stage,
          model: llmSpend.model,
          calls: sql<number>`count(*)::int`,
          inputTokens: sql<number>`sum(${llmSpend.inputTokens})::int`,
          outputTokens: sql<number>`sum(${llmSpend.outputTokens})::int`,
          costUsd: sql<string>`sum(${llmSpend.costUsd})`,
        })
        .from(llmSpend)
        .groupBy(llmSpend.stage, llmSpend.model)
        .orderBy(llmSpend.stage, llmSpend.model);
      return rows.map((row) => ({ ...row, stage: row.stage as SpendStage, costUsd: Number(row.costUsd) }));
    },

    async spentInMonth(now) {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
      const [row] = await db
        .select({ total: sql<string>`coalesce(sum(${llmSpend.costUsd}), 0)` })
        .from(llmSpend)
        .where(sql`${llmSpend.spentAt} >= ${start.toISOString()} AND ${llmSpend.spentAt} < ${end.toISOString()}`);
      return Number(row?.total ?? 0);
    },
  };
}
