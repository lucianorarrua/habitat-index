import { readFileSync } from "node:fs";
import type { ClaudeAnswer, ClaudeCall } from "../src/incidents/index.ts";

/** A result `claude -p` printed, recorded on 2026-12-24 with Claude Code 2.1.358 (its ids left out). */
const recorded = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/claude-code-${name}.json`, import.meta.url), "utf8")) as Record<string, unknown>;

const CLASSIFIED = recorded("classified");
/** Asked for a model it could not use, it answered with Opus and reported no error. */
export const OTHER_MODEL = recorded("other-model");
export const NOT_LOGGED_IN = recorded("not-logged-in");

/**
 * A failed result, in the recorded shape of another failure, with the text Claude Code's documentation gives
 * for this one (https://code.claude.com/docs/en/errors): these were not provoked for real.
 */
export const failing = (result: string, rest: object = {}) => ({ ...NOT_LOGGED_IN, api_error: undefined, result, ...rest });

export const LIMIT_TEXT = "You've hit your session limit · resets 3:45pm";
export const LIMIT_REACHED = failing(LIMIT_TEXT, { api_error_status: 429 });

/** The recorded success, answering `answer` instead. */
export const answering = (answer: unknown) => ({ ...CLASSIFIED, structured_output: answer, result: JSON.stringify(answer) });

/** Fake `claude -p`: answers each call with what `reply` gives for its prompt, and records the calls. */
export function fakeClaude(reply: (input: string, call: number) => object) {
  const calls: ClaudeCall[] = [];
  return {
    calls,
    async run(call: ClaudeCall): Promise<ClaudeAnswer> {
      calls.push(call);
      const result = reply(call.input, calls.length) as { is_error?: boolean };
      return { code: result.is_error ? 1 : 0, stdout: JSON.stringify(result), stderr: "" };
    },
  };
}
