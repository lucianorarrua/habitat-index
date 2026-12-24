import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectedErrorMessage } from "../../src/cli-errors.ts";
import {
  claudeCodeModels,
  classifierFrom,
  type DedupIncident,
  filterFrom,
  llmStagesFromEnv,
  LlmStageError,
  type LlmUsage,
  onSubscription,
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

const robbery = (id: string, title: string): DedupIncident => ({
  id,
  crimeType: "robo",
  occurredOn: "2026-12-01",
  occurredOnApproximate: false,
  locationText: "Moreno al 3600",
  neighborhood: "Sur",
  localityHint: "Santa Fe", locationPrecision: "neighborhood",
  vehicle: null,
  title,
  location: { longitude: -60.7, latitude: -31.633 },
  geocodedPrecision: "address",
  urbanArea: "gran-santa-fe",
  geocoder: "georef",
  status: "confirmed",
  reviewReason: null,
  dismissalReason: null,
  possibleDuplicateOf: null,
});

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
    expect(classifier.name).toBe("claude-code/claude-sonnet-5-6@extract-v3");
    expect(classifier.maxCostUsd(note(1))).toBe(0);
  });

  it("extracts too, but is no filter", async () => {
    const extractor = stagesOver(fakeClaude(() => answering({ incidents: [], discardReason: "statistics" }))).extractor();
    expect((await extractor.extract([note(1)])).answers).toEqual([{ incidents: [], discardReason: "statistics" }]);

    expect(() => filterFrom(`claude-code:${MODEL}`)).toThrow(/cannot act as the filter/);
  });

  it("judges whether two Incidents are the same one", async () => {
    const claude = fakeClaude(() => answering({ verdict: "same" }));
    const judge = stagesOver(claude).judge();

    const { answers, usage } = await judge.judge([{ a: robbery("a", "Arrebato a una mujer"), b: robbery("b", "Le robaron la cartera"), distanceMeters: 612.4 }]);

    expect(judge.name).toBe("claude-code/claude-sonnet-5-6@dedup-v5");
    expect(answers).toEqual([{ verdict: "same" }]);
    expect(usage).toEqual([{ model: MODEL, inputTokens: 2247, outputTokens: 80, costUsd: 0 }]);
    const [{ args, input }] = claude.calls as [{ args: string[]; input: string }];
    expect(JSON.parse(args[args.indexOf("--json-schema") + 1]!)).toMatchObject({
      required: ["verdict"],
      properties: { verdict: { enum: ["same", "different", "unsure"] } },
    });
    for (const text of ["Arrebato a una mujer", "Le robaron la cartera", "612 m apart"]) expect(input).toContain(text);
  });

  it("fails on the first call when another model answered, naming both, and records what it used", async () => {
    const claude = fakeClaude(() => OTHER_MODEL);

    const failure = await failureOf(stagesOver(claude, "claude-haiku-5-5").classifier().classify(notes(8)));

    expect(failure).toBeInstanceOf(LlmStageError);
    expect(expectedErrorMessage(failure)).toMatch(/claude-haiku-5-5.*claude-opus-5-6/);
    expect(claude.calls).toHaveLength(1);
    expect(failure.usage).toEqual([{ model: "claude-opus-5-6", inputTokens: 2243, outputTokens: 80, costUsd: 0 }]);
  });

  it.each([
    ["an answer", incident],
    ["no structured answer", undefined],
  ])("stops at a success with %s that names no model, since another one may have answered", async (_, structured_output) => {
    const claude = fakeClaude(() => ({ ...answering(incident), structured_output, modelUsage: undefined }));

    const failure = await failureOf(stagesOver(claude).classifier().classify(notes(8)));

    expect(failure).toBeInstanceOf(LlmStageError);
    expect(expectedErrorMessage(failure)).toMatch(/did not say which model answered on .*nota-n0\.html/);
    expect(claude.calls).toHaveLength(1);
    expect(failure.usage).toEqual([]);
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
    vi.stubEnv("CLAUDE_CODE_OAUTH_TOKEN", "test-login");
    const unneeded = ["DATABASE_URL", "TEST_DATABASE_URL", "POSTGRES_PASSWORD", "GEMINI_API_KEY", "OPENAI_API_KEY", "TYPESAFE_API_KEY"];
    for (const name of unneeded) vi.stubEnv(name, "test-secret");
    const command = executable("console.log(JSON.stringify({ input, args: process.argv.slice(2), env: process.env }))");

    const { code, stdout } = await spawnClaude({ command })({ args: ["-p", "--tools", ""], input: "Una nota" });

    const { env, ...received } = JSON.parse(stdout) as { env: Record<string, string> };
    expect(code).toBe(0);
    expect(received).toEqual({ input: "Una nota", args: ["-p", "--tools", ""] });
    expect(Object.keys(env).filter((name) => name.startsWith("ANTHROPIC") || name.startsWith("CLAUDE_CODE_USE"))).toEqual(["ANTHROPIC_CONFIG_DIR"]);
    // No Console sign-in saved on this machine is found, which would bill its organization once the login expires.
    expect(env.ANTHROPIC_CONFIG_DIR).toBe("/dev/null");
    expect(Object.keys(env).filter((name) => unneeded.includes(name))).toEqual([]);
    expect(env).toMatchObject({ PATH: process.env.PATH, HOME: process.env.HOME, CLAUDE_CODE_OAUTH_TOKEN: "test-login" });
    // Another account's login still works, and an "@file" in a note is never read from this disk.
    expect(env).toMatchObject({ CLAUDE_CONFIG_DIR: "/somewhere", CLAUDE_CODE_DISABLE_ATTACHMENTS: "1", CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1" });
  });

  it("says so when it is not installed, and when it prints no result", async () => {
    const classifierOver = (command: string) => claudeCodeModels({ model: MODEL, run: spawnClaude({ command }) }).classifier();

    expect(expectedErrorMessage(await failureOf(classifierOver("/nowhere/claude").classify(notes(1))))).toMatch(/not installed/);
    const broken = executable('console.error("unknown option --restricted"); process.exit(1)');
    const message = expectedErrorMessage(await failureOf(classifierOver(broken).classify(notes(1))));
    expect(message).toContain("unknown option --restricted");
    expect(message).toContain(note(0).url);
  });

  it("gives up on a call that never ends, naming its Publication", async () => {
    const hanging = executable("setInterval(() => {}, 1000)");
    const { classifier } = claudeCodeModels({ model: MODEL, run: spawnClaude({ command: hanging, timeoutMs: 300 }) });

    const message = expectedErrorMessage(await failureOf(classifier().classify(notes(1))));

    expect(message).toContain("did not answer in 0.3 s");
    expect(message).toContain(note(0).url);
  });

  /** A `claude` whose `auth status` prints `status`; it logs the first argument of each run. */
  function signedIn(status: string) {
    const log = join(mkdtempSync(join(tmpdir(), "fake-claude-log-")), "runs");
    const command = executable(`
      require("node:fs").appendFileSync(${JSON.stringify(log)}, process.argv[2] + "\\n");
      console.log(process.argv[2] === "auth" ? ${JSON.stringify(status)} : ${JSON.stringify(JSON.stringify(answering(incident)))});
    `);
    return { command, runs: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []) };
  }

  it.each(["claude.ai", "oauth_token"])("checks its login once, before the first call, and goes on with %s", async (authMethod) => {
    const { command, runs } = signedIn(JSON.stringify({ loggedIn: true, authMethod }));
    const stages = claudeCodeModels({ model: MODEL, run: onSubscription(spawnClaude({ command })) });

    await stages.classifier().classify(notes(3));
    await stages.classifier().classify(notes(1));

    expect(runs()).toEqual(["auth", "-p", "-p", "-p", "-p"]);
  });

  it.each([
    ["a Console account's key", JSON.stringify({ loggedIn: true, authMethod: "api_key", apiKeySource: "/login managed key" }), "/login managed key"],
    ["a subscription with a key next to it", JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiKeySource: "/login managed key" }), "/login managed key"],
    ["another way to sign in", JSON.stringify({ loggedIn: true, authMethod: "third_party" }), "third_party"],
    ["no login", JSON.stringify({ loggedIn: false, authMethod: "none" }), "not logged in"],
    ["a status with no method", JSON.stringify({ loggedIn: true }), "no readable answer"],
    ["a status that is no JSON", "Login: someone@example.com", "no readable answer"],
  ])("makes no call with %s", async (_, status, text) => {
    const { command, runs } = signedIn(status);
    const { classifier } = claudeCodeModels({ model: MODEL, run: onSubscription(spawnClaude({ command })) });

    const failure = await failureOf(classifier().classify(notes(8)));

    expect(failure).toBeInstanceOf(LlmStageError);
    expect(expectedErrorMessage(failure)).toContain(text);
    expect(expectedErrorMessage(failure)).not.toContain("someone@example.com");
    expect(runs()).toEqual(["auth"]);
  });

  it("makes no call when its login status never comes", async () => {
    const hanging = executable("setInterval(() => {}, 1000)");
    const { classifier } = claudeCodeModels({ model: MODEL, run: onSubscription(spawnClaude({ command: hanging, timeoutMs: 300 })) });

    expect(expectedErrorMessage(await failureOf(classifier().classify(notes(1))))).toContain("`claude auth status` did not answer");
  });

  it("checks it once for all the stages of a run, and also for a stage made on its own", async () => {
    const { command, runs } = signedIn(JSON.stringify({ loggedIn: true, authMethod: "claude.ai" }));
    vi.stubEnv("PATH", dirname(command));
    const spec = `claude-code:${MODEL}`;
    const { classifier, judge } = llmStagesFromEnv({ LLM_CLASSIFIER: spec, LLM_EXTRACTOR: spec, LLM_DEDUPLICATOR: spec });

    await classifier.classify(notes(1));
    await judge.judge([{ a: robbery("a", "Robo"), b: robbery("b", "Robo"), distanceMeters: 600 }]);
    expect(runs()).toEqual(["auth", "-p", "-p"]);

    await classifierFrom(spec).classify(notes(1));
    expect(runs().slice(3)).toEqual(["auth", "-p"]);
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
      expect(llmStagesFromEnv(env, runner).extractor.name).toBe("claude-code/claude-sonnet-5-6@extract-v3");
    }
  });
});
