import { type Db, schema, sql } from "@habitat/db";
import { TIME_ZONE } from "@habitat/shared";
import type { BudgetName, SpendLedger, SpendStage } from "../domain/ports.ts";

const { llmSpend } = schema;

/** Takes a transaction too, for a cost that must be recorded along with something else. */
export function drizzleSpendLedger(db: Pick<Db, "insert" | "select">): SpendLedger {
  return {
    async record(stage, usage, at, budget) {
      if (usage.length === 0) return;
      const spentAt = at.toISOString();
      await db
        .insert(llmSpend)
        .values(usage.map(({ model, inputTokens, outputTokens, costUsd }) => ({ stage, model, inputTokens, outputTokens, costUsd, spentAt, budget })));
    },

    async byStage() {
      const rows = await db
        .select({
          budget: llmSpend.budget,
          stage: llmSpend.stage,
          model: llmSpend.model,
          calls: sql<number>`count(*)::int`,
          inputTokens: sql<number>`sum(${llmSpend.inputTokens})::int`,
          outputTokens: sql<number>`sum(${llmSpend.outputTokens})::int`,
          costUsd: sql<string>`sum(${llmSpend.costUsd})`,
        })
        .from(llmSpend)
        .groupBy(llmSpend.budget, llmSpend.stage, llmSpend.model)
        .orderBy(llmSpend.budget, llmSpend.stage, llmSpend.model);
      return rows.map((row) => ({ ...row, budget: row.budget as BudgetName, stage: row.stage as SpendStage, costUsd: Number(row.costUsd) }));
    },

    async spentInMonth(now) {
      // The month starts at midnight of its first day in Santa Fe, not in UTC.
      const month = sql`date_trunc('month', ${now.toISOString()}::timestamptz AT TIME ZONE ${TIME_ZONE})`;
      const [row] = await db
        .select({ total: sql<string>`coalesce(sum(${llmSpend.costUsd}), 0)` })
        .from(llmSpend)
        .where(
          sql`${llmSpend.budget} = 'monthly' AND ${llmSpend.spentAt} >= (${month} AT TIME ZONE ${TIME_ZONE}) AND ${llmSpend.spentAt} < ((${month} + interval '1 month') AT TIME ZONE ${TIME_ZONE})`,
        );
      return Number(row?.total ?? 0);
    },

    async spentOnBackfill() {
      const [row] = await db
        .select({ total: sql<string>`coalesce(sum(${llmSpend.costUsd}), 0)` })
        .from(llmSpend)
        .where(sql`${llmSpend.budget} = 'backfill'`);
      return Number(row?.total ?? 0);
    },
  };
}
