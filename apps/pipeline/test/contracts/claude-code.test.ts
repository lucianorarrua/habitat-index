import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectedErrorMessage } from "../../src/cli-errors.ts";
import {
  claudeCodeModels,
  classifierFrom,
  filterFrom,
  llmStagesFromEnv,
  LlmStageError,
  type LlmUsage,
  type PublicationText,
  spawnClaude,
} from "../../src/incidents/index.ts";
import { answering, failing, fakeClaude, LIMIT_REACHED, NOT_LOGGED_IN, OTHER_MODEL } from "../fake-claude.ts";

const MODEL = "claude-sonnet-5-6";
const note = (n: number, text = "Anoche asaltaron un kiosco."): PublicationText => ({
  url: `https://www.unosantafe.com.ar/policiales/nota-n${n}.html`,
  title: "Robo",
  text,
  publishedOn: "2026-12-01",
});
const notes = (count: number) => Array.from({ length: count }, (_, i) => note(i));
const incident = { reportsIncident: true, discardReason: null };

const stagesOver = ({ run }: ReturnType<typeof fakeClaude>, model = MODEL) => claudeCodeModels({ model, run });
const failureOf = (promise: Promise<unknown>) => promise.then(() => expect.unreachable(), (error: unknown) => error as LlmStageError);

describe("Claude Code adapter contract", () => {
  it("asks `claude -p` for the stage's schema, with no tools, MCP servers or stored session, and records its tokens at no cost", async () => {
    const claude = fakeClaude(() => answering(incident));
    const classifier = stagesOver(claude).classifier();

    const { answers, usage } = await classifier.classify([note(1)]);

    const [{ args, input }] = claude.calls as [{ args: string[]; input: string }];
    const valueOf = (flag: string) => args[args.indexOf(flag) + 1];
    expect(args).toEqual(expect.arrayContaining(["-p", "--restricted", "--strict-mcp-config", "--no-session-persistence"]));
    expect([valueOf("--model"), valueOf("--tools"), valueOf("--output-format")]).toEqual([MODEL, "", "json"]);
    expect(JSON.parse(valueOf("--json-schema")!)).toMatchObject({ required: ["reportsIncident", "discardReason"] });
    expect(valueOf("--system-prompt")).toContain("Decide whether the news item reports at least one Incident");
    expect(input).toContain("Publication date: 2026-12-01");
    expect(answers).toEqual([{ reportsIncident: true }]);
    // As recorded: 2 input tokens and 2245 written to the prompt cache.
    expect(usage).toEqual([{ model: MODEL, inputTokens: 2247, outputTokens: 80, costUsd: 0 }]);
    expect(classifier.name).toBe("claude-code/claude-sonnet-5-6@extract-v2");
    expect(classifier.maxCostUsd(note(1))).toBe(0);
  });

  it("extracts and judges duplicates too, but is no filter", async () => {
    const extractor = stagesOver(fakeClaude(() => answering({ incidents: [], discardReason: "statistics" }))).extractor();
    expect((await extractor.extract([note(1)])).answers).toEqual([{ incidents: [], discardReason: "statistics" }]);

    expect(stagesOver(fakeClaude(() => ({}))).judge().name).toBe("claude-code/claude-sonnet-5-6@dedup-v2");
    expect(() => filterFrom(`claude-code:${MODEL}`)).toThrow(/cannot act as the filter/);
  });

  it("fails on the first call when another model answered, naming both, and records what it used", async () => {
    const claude = fakeClaude(() => OTHER_MODEL);

    const failure = await failureOf(stagesOver(claude, "claude-haiku-5-5").classifier().classify(notes(8)));

    expect(failure).toBeInstanceOf(LlmStageError);
    expect(expectedErrorMessage(failure)).toMatch(/claude-haiku-5-5.*claude-opus-5-6/);
    expect(claude.calls).toHaveLength(1);
    expect(failure.usage).toEqual([{ model: "claude-opus-5-6", inputTokens: 2243, outputTokens: 80, costUsd: 0 }]);
  });

  it("takes only a full model name, since what answers an alias cannot be checked", () => {
    expect(() => classifierFrom("claude-code:sonnet")).toThrow(/full name/);
    expect(() => classifierFrom("claude-code")).toThrow(/Unknown model/);
    expect(() => classifierFrom(`claude-code:${MODEL}:batch`)).toThrow(/Unknown model/);
  });

  it.each([
    ["its session limit", LIMIT_REACHED, "session limit · resets 3:45pm"],
    ["a weekly limit reported with no status", failing("You've hit your weekly limit · resets Mon 12:00am"), "weekly limit"],
    ["a spend limit", failing("You've hit your org's monthly spend limit · visit https://claude.ai/admin-settings/usage to raise it"), "spend limit"],
    ["a missing login", NOT_LOGGED_IN, "Not logged in"],
  ])("stops asking at %s, failing the stage instead of the Publications, and keeps what the calls before it used", async (_, result, text) => {
    const claude = fakeClaude((_input, call) => (call < 3 ? answering(incident) : result));

    const failure = await failureOf(stagesOver(claude).classifier().classify(notes(40)));

    expect(failure).toBeInstanceOf(LlmStageError);
    expect(expectedErrorMessage(failure)).toContain(text);
    expect(failure.usage).toHaveLength(2);
    // Whoever runs it can tell when it is always the same one.
    expect(expectedErrorMessage(failure)).toContain("https://www.unosantafe.com.ar/policiales/nota-n");
    // Only the calls already under way when it said so.
    expect(claude.calls.length).toBeLessThanOrEqual(6);
  });

  it.each([
    ["a refusal", failing("API Error: Sonnet 5.6 can't help with this. Start a new session to continue.", { stop_reason: "refusal" })],
    ["a note its safeguards flag", failing("API Error: Sonnet 5.6's safeguards flagged this message.")],
    ["a note that is too long", failing("Prompt is too long", { terminal_reason: "prompt_too_long" })],
    ["an answer the API's content filter blocks", failing("API Error: Output blocked by content filtering policy", { api_error_status: 400 })],
    ["an answer over the output limit", failing("API Error: Claude's response exceeded the 32000 output token maximum.")],
    ["no answer that fits the schema", failing("", { subtype: "error_max_structured_output_retries" })],
    ["a success with no structured output", { ...answering(null), structured_output: undefined }],
  ])("reports %s as that Publication's failure, keeping the others", async (_, result) => {
    const claude = fakeClaude((input) => (input.includes("ilegible") ? result : answering(incident)));

    const { answers } = await stagesOver(claude).classifier().classify([note(1), note(2, "Texto ilegible."), note(3)]);

    expect(answers).toEqual([{ reportsIncident: true }, { kind: "failed", reason: expect.any(String) }, { reportsIncident: true }]);
  });

  it("hands each call's tokens over as soon as it answers", async () => {
    const recorded: LlmUsage[] = [];

    const { usage } = await stagesOver(fakeClaude(() => answering(incident))).classifier().classify(notes(3), async (used) => void recorded.push(used));

    expect(recorded).toHaveLength(3);
    expect(usage).toEqual([]);
  });
});

describe("running `claude`", () => {
  afterEach(() => vi.unstubAllEnvs());

  /** An executable that stands for `claude`: `body` runs with `input` holding its standard input. */
  function executable(body: string) {
    const path = join(mkdtempSync(join(tmpdir(), "fake-claude-")), "claude");
    writeFileSync(path, `#!${process.execPath}\nconst input = require("node:fs").readFileSync(0, "utf8");\n${body}\n`);
    chmodSync(path, 0o755);
    return path;
  }

  it("passes it the prompt, but no API key nor anything else that would take it off the subscription", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "test-token");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://gateway.example.com");
    vi.stubEnv("CLAUDE_CODE_USE_BEDROCK", "1");
    vi.stubEnv("CLAUDE_CONFIG_DIR", "/somewhere");
    const command = executable("console.log(JSON.stringify({ input, args: process.argv.slice(2), env: process.env }))");

    const { code, stdout } = await spawnClaude({ command })({ args: ["-p", "--tools", ""], input: "Una nota" });

    const { env, ...received } = JSON.parse(stdout) as { env: Record<string, string> };
    expect(code).toBe(0);
    expect(received).toEqual({ input: "Una nota", args: ["-p", "--tools", ""] });
    expect(Object.keys(env).filter((name) => name.startsWith("ANTHROPIC") || name.startsWith("CLAUDE_CODE_USE"))).toEqual(["ANTHROPIC_CONFIG_DIR"]);
    // No Console sign-in saved on this machine is found, which would bill its organization once the login expires.
    expect(env.ANTHROPIC_CONFIG_DIR).toBe("/dev/null");
    // Another account's login still works, and an "@file" in a note is never read from this disk.
    expect(env).toMatchObject({ CLAUDE_CONFIG_DIR: "/somewhere", CLAUDE_CODE_DISABLE_ATTACHMENTS: "1", CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1" });
  });

  it("says so when it is not installed, and when it prints no result", async () => {
    const classifierOver = (command: string) => claudeCodeModels({ model: MODEL, run: spawnClaude({ command }) }).classifier();

    expect(expectedErrorMessage(await failureOf(classifierOver("/nowhere/claude").classify(notes(1))))).toMatch(/not installed/);
    const broken = executable('console.error("unknown option --restricted"); process.exit(1)');
    expect(expectedErrorMessage(await failureOf(classifierOver(broken).classify(notes(1))))).toContain("unknown option --restricted");
  });

  it("gives up on a call that never ends", async () => {
    const hanging = executable("setInterval(() => {}, 1000)");
    await expect(spawnClaude({ command: hanging, timeoutMs: 300 })({ args: [], input: "" })).rejects.toThrow(/did not answer/);
  });
});

describe("where claude-code may run", () => {
  const spec = `claude-code:${MODEL}`;

  it.each(["LLM_CLASSIFIER", "LLM_EXTRACTOR", "LLM_DEDUPLICATOR"])("not in the worker nor in scan, as %s", (variable) => {
    expect(() => llmStagesFromEnv({ [variable]: spec }, "jobs")).toThrow(`${variable}="${spec}" cannot run in the pipeline's jobs`);
  });

  it("in assess and in the backfill, with no API key set", () => {
    const env = { LLM_CLASSIFIER: spec, LLM_EXTRACTOR: spec, LLM_DEDUPLICATOR: spec };
    for (const runner of ["command", "backfill"] as const) {
      expect(llmStagesFromEnv(env, runner).extractor.name).toBe("claude-code/claude-sonnet-5-6@extract-v2");
    }
  });
});
