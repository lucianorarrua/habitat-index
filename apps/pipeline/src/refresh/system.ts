import { execFileSync, spawn } from "node:child_process";
import { closeSync, openSync, readFileSync } from "node:fs";
import { statfs } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { parseEnv } from "node:util";
import type { CommandOptions, CommandResult, RefreshDeps } from "./ports.ts";

/** The signal that is stopping this process, once one came. */
let stoppedBy: NodeJS.Signals | undefined;

/** The processes that this one started, those that they started, and so on. */
function descendants(): number[] {
  const processes = execFileSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" }).trim().split("\n").map((line) => line.trim().split(/\s+/).map(Number) as [number, number]);
  const childrenOf = (parent: number): number[] => processes.filter(([, ppid]) => ppid === parent).flatMap(([pid]) => [pid, ...childrenOf(pid)]);
  return childrenOf(process.pid);
}

/** Sends a signal, or none, only to tell whether the process is still there. */
function signal(pid: number, name: NodeJS.Signals | 0): boolean {
  try {
    return process.kill(pid, name);
  } catch {
    return false;
  }
}

/**
 * From here on, a signal to stop also stops what `commandRunner` runs, and this process waits for all of it to end before
 * it does: until then it holds the lock, so that nothing else starts writing meanwhile. Not all programs pass a signal on to
 * what they started (pnpm keeps SIGHUP to itself), so each process is told. Ctrl+C reaches them all from the terminal, and
 * they are only told if it is pressed again. When whoever started this process dies, that counts as a signal: pnpm may be
 * told to stop and not pass it on.
 */
export function stopWithCommands(): void {
  // Of a terminal that closed: what is printed meanwhile is lost, but it must not end this process before the others.
  for (const stream of [process.stdout, process.stderr]) stream.on("error", (error) => {
    if (!stoppedBy) throw error;
  });
  let stoppedAt = 0;
  const stop = (name: NodeJS.Signals, code: number) => {
    // One Ctrl+C may come twice at once: from the terminal, and from pnpm, which passes it on.
    if (name === "SIGINT" && Date.now() - stoppedAt < 1000) return;
    const running = descendants();
    if (name !== "SIGINT" || stoppedBy) for (const pid of running) signal(pid, "SIGTERM");
    if (stoppedBy) return;
    stoppedBy = name;
    stoppedAt = Date.now();
    console.error(`\nStopping, as soon as what is running ends (${name}).`);
    const wait = () => {
      if (running.some((pid) => signal(pid, 0))) setTimeout(wait, 100);
      else process.exit(code);
    };
    wait();
  };
  process.on("SIGINT", () => stop("SIGINT", 130));
  process.on("SIGTERM", () => stop("SIGTERM", 143));
  process.on("SIGHUP", () => stop("SIGHUP", 129));
  const starter = process.ppid;
  setInterval(() => {
    if (process.ppid !== starter && !stoppedBy) stop("SIGTERM", 143);
  }, 500).unref();
}

/** Runs commands of this machine in `root`. After a signal to stop, no other starts, and the one running never returns. */
export const commandRunner =
  (root: string): RefreshDeps["run"] =>
  (command: string, args: string[], { env, output = "show", stdin, stdout }: CommandOptions = {}) =>
    new Promise<CommandResult>((resolve, reject) => {
      if (stoppedBy) return;
      const files = [stdin && openSync(stdin, "r"), stdout && openSync(stdout, "w")].map((file) => (typeof file === "number" ? file : undefined));
      const [input, target] = files;
      const child = spawn(command, args, {
        cwd: root,
        env: { ...process.env, ...env },
        stdio: output === "terminal" ? "inherit" : [input ?? "ignore", target ?? "pipe", "pipe"],
      });
      // The child has its own copies.
      for (const file of files) if (file !== undefined) closeSync(file);
      const result = { output: "", errors: "" };
      child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
        result.output += chunk;
        if (output === "show") process.stdout.write(chunk);
      });
      child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
        result.errors += chunk;
        if (output === "show") process.stderr.write(chunk);
      });
      child.on("error", reject);
      // A command that a signal ended has no exit code.
      child.on("close", (code) => {
        if (!stoppedBy) resolve({ code: code ?? 1, ...result });
      });
    });

/** Asks on this terminal. */
export const askOnTerminal: RefreshDeps["ask"] = (question) =>
  new Promise((resolve) => {
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    // Ctrl+C stops the refresh, as anywhere else in it.
    terminal.on("SIGINT", () => process.kill(process.pid, "SIGINT"));
    terminal.on("close", () => resolve(undefined));
    terminal.question(question, (answer) => {
      resolve(answer);
      terminal.close();
    });
  });

export async function freeBytes(directory: string): Promise<number> {
  const { bavail, bsize } = await statfs(directory);
  return bavail * bsize;
}

/**
 * The settings of the checkout, with the same precedence that `node --env-file` gives the other commands. They are not put
 * in this process's environment: the commands it runs would get them from there, even after the files change with a pull.
 */
export function settingsOf(root: string, env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const settings: NodeJS.ProcessEnv = {};
  for (const file of [".env.example", ".env", ".env.local"]) {
    try {
      Object.assign(settings, parseEnv(readFileSync(join(root, file), "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return { ...settings, ...env };
}
