import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect, sql } from "@habitat/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assessmentFrom, assessmentText } from "../src/assessment-text.ts";
import { backfillLock } from "../src/backfill-lock.ts";
import type { FeedScanReport } from "../src/jobs.ts";
import { backUp, backupsToDelete } from "../src/refresh/backups.ts";
import { programCheck } from "../src/refresh/refresh.ts";
import { commandRunner, settingsOf } from "../src/refresh/system.ts";
import { scanReportFrom, scanReportText } from "../src/scan-report-text.ts";
import { testDatabaseUrl } from "./env.ts";
import { fakeMachine } from "./fake-refresh.ts";

describe("which backups are deleted", () => {
  const backup = (day: string) => `refresh-${day}-100600-x1.dump`;

  it("keeps the last five and the first of each month", () => {
    const days = ["2026-11-03", "2026-11-20", "2026-12-01", "2026-12-05", "2026-12-10", "2026-12-15", "2026-12-20", "2026-12-25", "2026-12-30"];

    expect(backupsToDelete(days.map(backup))).toEqual([backup("2026-11-20"), backup("2026-12-05")]);
    expect(backupsToDelete(days.slice(0, 5).map(backup))).toEqual([]);
  });

  it("never names a file that this command did not make", () => {
    const byHand = ["habitat-2026-12-31-1006.dump", "habitat-pre-merge-31.dump", "refresh-2026-12-01.dump", "copy-of-refresh-2026-12-02-100600-x1.dump", "refresh-2026-12-02-100600-x1.dump.bak"];
    const ours = Array.from({ length: 9 }, (_, i) => backup(`2026-12-1${i}`));

    expect(backupsToDelete([...byHand, ...ours])).toEqual(ours.slice(1, 4));
  });
});

describe("a backup", () => {
  let machine: ReturnType<typeof fakeMachine>;
  let folder: string;
  const files = () => readdirSync(folder).sort();
  const old = Array.from({ length: 7 }, (_, i) => `refresh-2026-12-0${i + 1}-100600-x1.dump`);
  beforeEach(() => {
    machine = fakeMachine();
    folder = join(machine.root, ".ignore/backups");
    mkdirSync(folder, { recursive: true });
    for (const file of ["habitat-by-hand.dump", ...old]) writeFileSync(join(folder, file), "old");
  });
  afterEach(() => rmSync(machine.root, { recursive: true, force: true }));

  it("deletes the old ones once the new one was read whole, and what an interrupted run left", async () => {
    writeFileSync(join(folder, "refresh-2026-12-30-100600-x1.dump.partial"), "cut");

    await backUp(machine.deps);

    expect(files()).toEqual(["habitat-by-hand.dump", old[0], ...old.slice(3), "refresh-2026-12-31-100600-x100.dump"]);
  });

  it.each([["pg_dump"], ["pg_restore --list"], ["pg_restore -f"]])("deletes none when %s fails", async (command) => {
    machine.failing.set(`docker compose --profile local exec -T db sh -c ${command}`, "boom");

    await expect(backUp(machine.deps)).rejects.toThrow();

    expect(files().filter((file) => !file.endsWith(".partial"))).toEqual(["habitat-by-hand.dump", ...old]);
  });

  it("does not start without room on the disk", async () => {
    await expect(backUp({ ...machine.deps, freeBytes: async () => 7e9 })).rejects.toThrow("There are 7.0 GB free on the disk, and a backup may need up to 8.0 GB.");
    expect(machine.calls).toEqual([]);
  });
});

describe("what it reads of the other commands", () => {
  it("is what scan prints", () => {
    const feeds: FeedScanReport[] = [
      { feedUrl: "https://example.com/feed", outcome: "reached_end" },
      { feedUrl: "https://example.com/noticia/{id}--x", outcome: "stopped_short" },
      { feedUrl: "https://example.com/map.xml", outcome: "failed", error: "GET answered 503 (busy)" },
    ];

    expect(scanReportFrom(`Ran 9 jobs, 1 failed.\n${scanReportText(feeds)}\n`)).toEqual(feeds);
    expect(scanReportFrom(scanReportText([{ feedUrl: "https://example.com/feed", outcome: "failed", error: "first\nsecond" }]))).toEqual([{ feedUrl: "https://example.com/feed", outcome: "failed", error: "first" }]);
  });

  it("is what assess prints", () => {
    expect(assessmentFrom(`$ node src/main.ts\n${assessmentText({ assessed: [{ url: "a", outcome: "filtered_out" }], deferred: ["b", "c"] })}\n`)).toEqual({ assessed: 1, failed: 0, deferred: 2 });
    expect(assessmentFrom(assessmentText({ assessed: [], deferred: [] }))).toEqual({ assessed: 0, failed: 0, deferred: 0 });
    expect(assessmentFrom(assessmentText({ assessed: [{ url: "a", outcome: "failed", failure: "refused" }, { url: "b", outcome: "filtered_out" }], deferred: [] }))).toEqual({ assessed: 2, failed: 1, deferred: 0 });
    expect(assessmentFrom("nothing")).toBeUndefined();
  });
});

describe("the commands and the settings of this machine", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "habitat-refresh-"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("tells how a command ended and what it printed, with files as its input and output", async () => {
    const run = commandRunner(root);

    expect(await run("sh", ["-c", 'echo "$GREETING"; echo no >&2; exit 3'], { output: "collect", env: { GREETING: "hello" } })).toEqual({ code: 3, output: "hello\n", errors: "no\n" });
    await run("sh", ["-c", "echo written"], { stdout: join(root, "out") });
    expect(readFileSync(join(root, "out"), "utf8")).toBe("written\n");
    expect((await run("cat", [], { stdin: join(root, "out"), output: "collect" })).output).toBe("written\n");
    await expect(run("no-such-command-here", [])).rejects.toThrow(/ENOENT/);
  });

  it("reads the settings with the precedence of the other commands", () => {
    writeFileSync(join(root, ".env.example"), "A=example\nB=example\nC=example\n");
    writeFileSync(join(root, ".env.local"), "B=local\nC=local\n");

    expect(settingsOf(root, { C: "" })).toEqual({ A: "example", B: "local", C: "" });
  });
});

describe("the check of the program in LISTINGS_COMMAND", () => {
  const isThere = async (command: string) => (await commandRunner(tmpdir())("sh", ["-c", programCheck(command)], { output: "collect" })).code === 0;

  it.each([["node"], ["node read.mjs --all"], ["FOLDER='a b' node read.mjs"], ["cd / && node read.mjs"], [`"${process.execPath}" read.mjs`]])("finds that of %s", async (command) => {
    expect(await isThere(command)).toBe(true);
  });

  it.each([["no-such-program --all"], ["/no/such/program"], [import.meta.filename], [tmpdir()]])("does not find that of %s", async (command) => {
    expect(await isThere(command)).toBe(false);
  });

  it("does not run it", async () => {
    const file = join(tmpdir(), `habitat-ran-${process.pid}`);

    await isThere(`touch ${file}`);

    expect(existsSync(file)).toBe(false);
  });
});

describe("a signal", () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "habitat-signal-"));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));
  const log = () => readFileSync(join(folder, "log"), "utf8");

  /** Starts a process that runs, through a shell, a command that takes a while to end once told to. */
  async function start([command, ...args]: string[] = [process.execPath, "parent.ts"]) {
    const slow = `const w = (t) => require("fs").appendFileSync("log", t + "\\n"); for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { w("told"); setTimeout(() => { w("ended"); process.exit(0); }, 400); }); w("up"); setTimeout(() => {}, 20000);`;
    writeFileSync(join(folder, "slow.cjs"), slow);
    writeFileSync(
      join(folder, "parent.ts"),
      `import { commandRunner, stopWithCommands } from ${JSON.stringify(join(import.meta.dirname, "../src/refresh/system.ts"))};
       import { appendFileSync } from "node:fs";
       process.on("exit", () => appendFileSync("log", "parent out\\n"));
       stopWithCommands();
       await commandRunner(${JSON.stringify(folder)})("sh", ["-c", "node slow.cjs; true"]);
       appendFileSync("log", "went on\\n");`,
    );
    const parent = spawn(command!, args, { cwd: folder, stdio: "ignore", detached: true });
    const ended = new Promise<number | null>((resolve) => parent.on("close", resolve));
    await vi.waitFor(() => expect(log()).toBe("up\n"), 10_000);
    return { pid: parent.pid!, ended };
  }

  it.each([
    ["SIGTERM", 143],
    ["SIGHUP", 129],
  ] as const)("%s to the refresh alone ends what it runs first, and nothing more starts", async (signal, code) => {
    const { pid, ended } = await start();

    process.kill(pid, signal);

    expect(await ended).toBe(code);
    expect(log()).toBe("up\ntold\nended\nparent out\n");
  });

  it("stops the same way when whoever started it dies and does not tell it, as pnpm may", async () => {
    const { pid, ended } = await start(["sh", "-c", `"${process.execPath}" parent.ts; true`]);

    process.kill(pid, "SIGKILL");

    await ended;
    await vi.waitFor(() => expect(log()).toBe("up\ntold\nended\nparent out\n"), 10_000);
  });

  it("Ctrl+C, which the terminal sends to all of them, waits for them too", async () => {
    const { pid, ended } = await start();

    process.kill(-pid, "SIGINT");
    // pnpm passes its own on too: it is not pressed twice.
    setTimeout(() => process.kill(pid, "SIGINT"), 100);

    expect(await ended).toBe(130);
    expect(log()).toBe("up\ntold\nended\nparent out\n");
  });
});

describe("the lock", () => {
  it("tells, in words that fit any of the commands, when the run lost it", async () => {
    const [one, other] = [connect(testDatabaseUrl()), connect(testDatabaseUrl())];
    try {
      const lock = backfillLock(one.db);
      await lock.run(async () => {
        await expect(lock.check()).resolves.toBeUndefined();
        await other.db.execute(sql`SELECT pg_terminate_backend(pid) FROM pg_locks WHERE locktype = 'advisory' AND pid <> pg_backend_pid()`);
        await expect(lock.check()).rejects.toThrow(/^This run lost its lock/);
      });
    } finally {
      await one.close();
      await other.close();
    }
  });

  it("lets only one run at a time, from any connection, and is free again after one that failed", async () => {
    const [one, other] = [connect(testDatabaseUrl()), connect(testDatabaseUrl())];
    try {
      const [first, second] = [backfillLock(one.db), backfillLock(other.db)];
      await first.run(async () => {
        await expect(second.run(async () => "ran")).rejects.toThrow(/a worker or a refresh is already running/);
      });
      await expect(first.run(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
      expect(await second.run(async () => "ran")).toBe("ran");
    } finally {
      await one.close();
      await other.close();
    }
  });
});
