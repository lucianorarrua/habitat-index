import { type Db, exclusiveLock } from "@habitat/db";
import { UsageError } from "./cli-errors.ts";

/** Keeps `backfill`, `reprocess`, `worker` and `pnpm refresh` to one run at a time between them: two would pay for the same calls and deduplicate at once. */
export function backfillLock(db: Db) {
  const lock = exclusiveLock(db, "backfill");
  return {
    async run<T>(work: () => Promise<T>): Promise<T> {
      const run = await lock.run(work);
      if (!run.ran) throw new UsageError("A backfill, a reprocess, a worker or a refresh is already running: wait for it to end, or stop it, before starting this one.");
      return run.result;
    },
    /** Throws unless this run still holds the lock: once its connection drops, another run may have started. */
    async check(): Promise<void> {
      if (await lock.isHeld()) return;
      throw new UsageError(
        "The backfill lost its lock because its connection to the database dropped, so it stopped before sending anything else to a model. " +
          "Check that no other backfill or reprocess is running and run it again: it goes on from here, and what was already paid for is not paid again.",
      );
    },
  };
}

export type BackfillLock = ReturnType<typeof backfillLock>;
