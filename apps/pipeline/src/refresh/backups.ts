import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { TIME_ZONE } from "@habitat/shared";
import { type RefreshDeps, RefreshStopped } from "./ports.ts";

const KEPT = 5;

/** The backups this command makes: the moment, in Santa Fe, and the database's next transaction when it began. No other file is ever touched. */
const BACKUP = /^refresh-(\d{4}-\d{2})-\d{2}-\d{6}-x\d+\.dump$/;
/** One that was cut short. */
const UNFINISHED = /^refresh-\d{4}-\d{2}-\d{2}-\d{6}-x\d+\.dump\.partial$/;

/** Of the files in the folder, those to delete: all that this command made but the last `KEPT` and the first of each month. */
export function backupsToDelete(files: string[]): string[] {
  const ours = files.filter((file) => BACKUP.test(file)).sort();
  const months = new Set<string>();
  const firsts = ours.filter((file) => {
    const month = BACKUP.exec(file)![1]!;
    return !months.has(month) && months.add(month);
  });
  return ours.slice(0, -KEPT).filter((file) => !firsts.includes(file));
}

const gigabytes = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;

/** Runs a script inside the database's container, where the Postgres tools of its version are. */
export const inDatabase = (script: string): [string, string[]] => ["docker", ["compose", "--profile", "local", "exec", "-T", "db", "sh", "-c", script]];

/**
 * Backs the database up to `.ignore/backups/`, checks that the whole file can be read, and only then deletes the old
 * ones. When nothing was written to the database since the last one, made today by a run that then failed, that one stands.
 */
export async function backUp({ root, run, now, say, freeBytes, database }: Pick<RefreshDeps, "root" | "run" | "now" | "say" | "freeBytes" | "database">): Promise<void> {
  const directory = join(root, ".ignore/backups");
  mkdirSync(directory, { recursive: true });
  for (const file of readdirSync(directory)) if (UNFINISHED.test(file)) rmSync(join(directory, file));

  // "2026-12-31 10:06:00"
  const [day, time] = now().toLocaleString("sv-SE", { timeZone: TIME_ZONE }).split(" ") as [string, string];
  // Read before the backup starts: a write during it makes the next run back up again.
  const transaction = await database.nextTransaction();
  const last = readdirSync(directory).filter((file) => BACKUP.test(file)).sort().at(-1);
  if (last?.startsWith(`refresh-${day}-`) && last.endsWith(`-x${transaction}.dump`)) {
    say(`Nothing changed in the database since ${last}: not repeated.`);
    return;
  }

  // The backup is compressed, so it never takes as much as the database.
  const [free, needed] = [await freeBytes(directory), await database.sizeBytes()];
  if (free < needed) throw new RefreshStopped(`There are ${gigabytes(free)} free on the disk, and a backup may need up to ${gigabytes(needed)}.`);

  const name = `refresh-${day}-${time.replaceAll(":", "")}-x${transaction}.dump`;
  const file = join(directory, name);
  const partial = `${file}.partial`;
  say(`Writing ${name}: it takes about 5 minutes.`);
  const dump = await run(...inDatabase('pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"'), { stdout: partial });
  if (dump.code !== 0 || !existsSync(partial)) throw new RefreshStopped(`pg_dump failed (exit code ${dump.code}).`);

  // The list is at the start of the file, so it does not tell a file cut short: that takes reading it to the end.
  const list = await run(...inDatabase("pg_restore --list"), { stdin: partial, output: "collect" });
  if (list.code !== 0 || !list.output.includes("TABLE DATA")) throw new RefreshStopped("The new backup cannot be read, or has no data. No earlier one was deleted.");
  const read = await run(...inDatabase("pg_restore -f /dev/null"), { stdin: partial });
  if (read.code !== 0) throw new RefreshStopped("The new backup cannot be read to the end. No earlier one was deleted.");
  renameSync(partial, file);
  say(`Checked: ${gigabytes(statSync(file).size)}.`);

  for (const old of backupsToDelete(readdirSync(directory))) {
    rmSync(join(directory, old));
    say(`Deleted an old one: ${old}.`);
  }
}
