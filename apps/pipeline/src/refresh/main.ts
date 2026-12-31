/**
 * Updates the data, backs the database up and publishes the map: docs/updating-the-app.md.
 *
 *   pnpm refresh [--ask | --auto] [--prices | --no-prices]
 */
import { fileURLToPath } from "node:url";
import { connect, sql } from "@habitat/db";
import { backfillLock } from "../backfill-lock.ts";
import { expectedErrorMessage } from "../cli-errors.ts";
import { checkSubscription, drizzleAssessmentRepository, drizzlePlacementRepository, llmStagesFromEnv, spawnClaude } from "../incidents/index.ts";
import { STORE_PUBLICATION } from "../jobs.ts";
import { GRAN_SANTA_FE_HISTORY } from "../sources/index.ts";
import { RefreshStopped } from "./ports.ts";
import { IDENTITY_QUERY, refresh, refreshRequestFrom } from "./refresh.ts";
import { askOnTerminal, commandRunner, freeBytes, settingsOf, stopWithCommands } from "./system.ts";

const root = fileURLToPath(new URL("../../../..", import.meta.url)).replace(/\/$/, "");
const settings = settingsOf(root, process.env);
const { db, close } = connect(settings.DATABASE_URL ?? "");
const lock = backfillLock(db);
stopWithCommands();

async function one(query: string): Promise<string> {
  const [row] = await db.execute<{ value: string }>(sql.raw(`SELECT (${query})::text AS value`));
  return row!.value;
}

const usesSubscription = ["LLM_FILTER", "LLM_CLASSIFIER", "LLM_EXTRACTOR", "LLM_DEDUPLICATOR"].some((stage) => settings[stage]?.startsWith("claude-code"));

try {
  process.exitCode = await refresh(refreshRequestFrom(process.argv.slice(2)), {
    root,
    run: commandRunner(root),
    now: () => new Date(),
    say: (text) => console.log(text),
    interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
    ask: askOnTerminal,
    freeBytes,
    models: () => {
      const { filter, classifier, extractor, judge } = llmStagesFromEnv(settings);
      return [filter, classifier, extractor, judge].map(({ name }) => name);
    },
    checkSubscription: usesSubscription ? () => checkSubscription(spawnClaude({ env: settings })) : undefined,
    listingsCommand: settings.LISTINGS_COMMAND || undefined,
    database: {
      exclusively: lock.run,
      checkLock: lock.check,
      identity: () => one(IDENTITY_QUERY),
      nextTransaction: () => one("pg_snapshot_xmax(pg_current_snapshot())"),
      sizeBytes: async () => Number(await one("pg_database_size(current_database())")),
      pendingReview: async () => (await drizzlePlacementRepository(db).pending()).length,
      unassessed: () => drizzleAssessmentRepository(db).countPending(GRAN_SANTA_FE_HISTORY.until),
      pagesNotRead: async () => Number(await one(`SELECT count(*) FROM pgboss.job WHERE name = '${STORE_PUBLICATION}' AND state IN ('created', 'retry', 'active')`)),
    },
  });
} catch (error) {
  // What the operator can fix prints its message alone; anything else surfaces with its stack trace.
  const message = error instanceof RefreshStopped ? error.message : expectedErrorMessage(error);
  if (message === undefined) throw error;
  console.error(message);
  process.exitCode = 1;
} finally {
  await close();
}
