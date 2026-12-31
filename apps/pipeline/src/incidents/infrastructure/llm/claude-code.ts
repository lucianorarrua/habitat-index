import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import type { LlmUsage } from "../../domain/ports.ts";
import { EFFORT } from "./anthropic.ts";
import { type StructuredCall, structuredStages } from "./structured-stages.ts";
import { callEach, LlmHalt, LlmUnusableAnswer } from "./transport.ts";

/** One run of `claude`: its arguments and what it reads from standard input. */
export type ClaudeCall = { args: string[]; input: string };

export type ClaudeAnswer = { code: number | null; stdout: string; stderr: string };

/** How the adapter reaches Claude Code. Tests pass a fake that answers with recorded results. */
export type ClaudeRunner = (call: ClaudeCall) => Promise<ClaudeAnswer>;

/**
 * The environment `claude` runs with: this process's, without the database's address and the providers' keys,
 * which it has no use for, nor the variables that change how Claude Code authenticates or which model it calls
 * (`ANTHROPIC_API_KEY` would bill the API with no notice), except the two that choose which subscription login it uses.
 */
function subscriptionEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const kept = Object.entries(env).filter(
    ([name]) => !/^(ANTHROPIC_|CLAUDE|POSTGRES_)|DATABASE_URL$|_API_KEY$/.test(name) || name === "CLAUDE_CONFIG_DIR" || name === "CLAUDE_CODE_OAUTH_TOKEN",
  );
  return {
    ...Object.fromEntries(kept),
    // Where the Console sign-ins are: with none to find, an expired login fails instead of billing one's organization.
    ANTHROPIC_CONFIG_DIR: "/dev/null",
    // The notes are other people's text: an "@path" in one must not put a local file in the prompt.
    CLAUDE_CODE_DISABLE_ATTACHMENTS: "1",
    CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1",
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
  };
}

/** `claude` was still running when its time was up. */
class ClaudeTimeout extends LlmHalt {}

/** Runs the `claude` installed on this machine, away from any project's files. It retries API failures by itself. */
export const spawnClaude =
  ({ command = "claude", timeoutMs = 10 * 60_000, env = process.env } = {}): ClaudeRunner =>
  ({ args, input }) =>
    new Promise((resolve, reject) => {
      const child = spawn(command, args, { cwd: tmpdir(), env: subscriptionEnv(env) });
      let stdout = "";
      let stderr = "";
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, timeoutMs);
      child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
      child.on("error", (cause: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        reject(cause.code === "ENOENT" ? new LlmHalt("Claude Code is not installed: there is no `claude` command.", undefined, { cause }) : cause);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (timedOut) reject(new ClaudeTimeout(`Claude Code did not answer in ${timeoutMs / 1000} s.`));
        else resolve({ code, stdout, stderr });
      });
      // It may exit without reading its input; how it exited says why.
      child.stdin.on("error", () => {});
      child.stdin.end(input);
    });

/** Why Claude Code would not run on a subscription, from what `claude auth status` printed; `undefined` when it would. */
function offSubscription({ code, stdout, stderr }: ClaudeAnswer): string | undefined {
  let status: { authMethod?: unknown; apiKeySource?: unknown } | null;
  try {
    status = JSON.parse(stdout) as typeof status;
  } catch {
    status = null;
  }
  // What it printed is left out, since it may name the account.
  if (typeof status?.authMethod !== "string") return `\`claude auth status\` gave no readable answer (exit code ${code}) ${stderr.trim().slice(0, 500)}`.trim();
  if (status.apiKeySource) return `it holds an API key (${String(status.apiKeySource)}), which could be billed`;
  if (status.authMethod === "none") return "it is not logged in";
  if (status.authMethod !== "claude.ai" && status.authMethod !== "oauth_token") return `it is signed in with "${status.authMethod}"`;
  return undefined;
}

/**
 * Makes sure that Claude Code is signed in with a subscription and holds no API key: the environment cannot rule out the
 * key `/login` keeps for a Console account, which bills the API. It uses none of the subscription.
 */
export async function checkSubscription(run: ClaudeRunner): Promise<void> {
  const reason = await run({ args: ["auth", "status"], input: "" }).then(offSubscription, (error: unknown) => {
    if (error instanceof ClaudeTimeout) return "`claude auth status` did not answer";
    throw error;
  });
  if (reason) {
    throw new LlmHalt(`Cannot tell that Claude Code would use a subscription: ${reason}. Run \`claude\`, then /logout and /login with the subscription's account.`);
  }
}

/** The runner that makes that check (see `checkSubscription`) once, before its first call. */
export function onSubscription(run: ClaudeRunner): ClaudeRunner {
  let checked: Promise<void> | undefined;
  return async (call) => {
    await (checked ??= checkSubscription(run));
    return run(call);
  };
}

/** What a stage stops with when Claude Code answers no more, on `key`, for the reason it gives. */
export const claudeStoppedText = (key: string, reason: string): string => `Claude Code stopped answering, on ${key}: ${reason}`;

/** Reads back, from all that a command printed, what Claude Code said of the subscription's limit, when that is what stopped it. */
export const claudeLimitFrom = (output: string): string | undefined => new RegExp(claudeStoppedText(".*?", "(.*\\blimit\\b.*)")).exec(output)?.[1]?.trim();

/** What `claude -p --output-format json` prints. */
type ClaudeResult = {
  subtype: string;
  is_error: boolean;
  stop_reason?: string | null;
  terminal_reason?: string;
  result?: string;
  structured_output?: Record<string, unknown> | null;
  modelUsage?: Record<string, { inputTokens: number; outputTokens: number; cacheReadInputTokens: number; cacheCreationInputTokens: number }>;
};

/**
 * How Claude Code words the errors that come from what a request carries, or what it made the model write; see
 * "Request errors" in its error reference. An HTTP 400 alone does not tell: a disabled organization gives it too.
 */
const REQUEST_ERROR = /can't help with this|safeguards flagged|appears to violate our Usage Policy|blocked by content filtering|output token maximum/;

/** Why the request got no answer because of what it carries, so asking again would not help; `undefined` when it is not that. */
function unanswerable({ subtype, is_error, stop_reason, terminal_reason, result = "", structured_output }: ClaudeResult): string | undefined {
  if (subtype === "error_max_structured_output_retries") return "gave no answer that fits the schema";
  if (terminal_reason === "prompt_too_long") return "found the request too long";
  if (stop_reason === "refusal" || (is_error && REQUEST_ERROR.test(result))) return `stopped with "${result}"`;
  if (!is_error && !structured_output) return "gave no structured answer";
  return undefined;
}

/** Tokens of every kind, at no cost: a subscription does not bill each call. */
const usageOf = (model: string, { modelUsage = {} }: ClaudeResult): LlmUsage => {
  const used = Object.values(modelUsage);
  return {
    model,
    inputTokens: used.reduce((total, u) => total + u.inputTokens + u.cacheReadInputTokens + u.cacheCreationInputTokens, 0),
    outputTokens: used.reduce((total, u) => total + u.outputTokens, 0),
    costUsd: 0,
  };
};

function parseResult({ code, stdout, stderr }: ClaudeAnswer, key: string): ClaudeResult {
  try {
    return JSON.parse(stdout) as ClaudeResult;
  } catch (cause) {
    throw new LlmHalt(`Claude Code printed no result on ${key} (exit code ${code}): ${(stderr || stdout).trim().slice(0, 500)}`, undefined, { cause });
  }
}

/** The subscription may reach its limit at any call, and that loses the answers of the lot under way. */
const MAX_LOT_SIZE = 20;

export type ClaudeCodeOptions = { model: string; run?: ClaudeRunner; concurrency?: number };

/**
 * Claude models through Claude Code (`claude -p`), on the subscription it is signed in with instead of an
 * API key. Only a Publication's own failures (a refusal, no valid answer) are told as such; anything else, such
 * as the subscription's limit, stops the stage, since the next calls would fail too.
 */
export function claudeCodeModels({ model, run = onSubscription(spawnClaude()), concurrency = 4 }: ClaudeCodeOptions) {
  // An alias may stand for any version, so nothing could tell whether the right model answered.
  if (!model.startsWith("claude-")) throw new Error(`"${model}" is not a model's full name: use one such as claude-code:claude-sonnet-5-6.`);

  /** Claude Code may answer with another model and report no error, so the first call goes alone. */
  let verified = false;

  const call: StructuredCall = (requests, task, record) =>
    callEach(requests, { concurrency, record, firstAlone: !verified }, async ({ key, prompt }) => {
      const answer = await run({
        args: [
          ...["-p", "--model", model, "--effort", EFFORT[task.stage]],
          ...["--tools", "", "--restricted", "--strict-mcp-config", "--no-session-persistence"],
          // Otherwise a note its safeguards flag would be answered by another model.
          ...["--settings", JSON.stringify({ switchModelsOnFlag: false })],
          ...["--system-prompt", task.system, "--json-schema", JSON.stringify(task.schema), "--output-format", "json"],
        ],
        input: prompt,
      }).catch((error: unknown) => {
        throw error instanceof ClaudeTimeout ? new LlmHalt(`${error.message} It was on ${key}.`, undefined, { cause: error }) : error;
      });
      const result = parseResult(answer, key);
      const models = Object.keys(result.modelUsage ?? {});
      const other = models.find((used) => used !== model);
      if (other) {
        throw new LlmHalt(
          `Claude Code was asked for ${model} but ${other} answered: your organization may restrict it, or it does not exist. Choose another model.`,
          usageOf(other, result),
        );
      }
      if (!result.is_error && models.length === 0) throw new LlmHalt(`Claude Code did not say which model answered on ${key}, so it may not be ${model}.`);
      const usage = usageOf(model, result);
      const reason = unanswerable(result);
      if (reason) throw new LlmUnusableAnswer(`${model} ${reason} on ${key}.`, usage);
      // A call the limit or a missing login turned away used no model.
      if (result.is_error) throw new LlmHalt(claudeStoppedText(key, result.result || result.subtype), models.length > 0 ? usage : undefined);
      verified = true;
      return { answer: result.structured_output!, usage };
    });

  const { classifier, extractor, judge } = structuredStages(`claude-code/${model}`, call, () => 0);
  return {
    classifier: () => ({ ...classifier(), maxLotSize: MAX_LOT_SIZE }),
    extractor: () => ({ ...extractor(), maxLotSize: MAX_LOT_SIZE }),
    judge,
  };
}
