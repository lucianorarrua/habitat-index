import { spawn } from "node:child_process";
import { closeSync, openSync, readFileSync } from "node:fs";
import { statfs } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { parseEnv } from "node:util";
import type { CommandOptions, CommandResult, RefreshDeps } from "./ports.ts";

/** Runs commands of this machine in `root`. */
export const commandRunner =
  (root: string): RefreshDeps["run"] =>
  (command: string, args: string[], { env, output = "show", stdin, stdout }: CommandOptions = {}) =>
    new Promise<CommandResult>((resolve, reject) => {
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
      child.on("close", (code) => resolve({ code: code ?? 1, ...result }));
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
