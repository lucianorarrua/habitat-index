import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { expectedErrorMessage, UsageError } from "../src/cli-errors.ts";
import { CensusNotLoaded, LayerAreaNotLoaded } from "../src/layers/index.ts";
import { IncidentMergedIntoItself, IncidentNotFound, IncidentWithoutLocation, InvalidExport, LlmStageError } from "../src/incidents/index.ts";

describe("the CLI's handling of a failed command", () => {
  it.each([
    ["a usage error", new UsageError("Usage: resolve <id> confirm")],
    ["an unknown Incident", new IncidentNotFound("No Incident has the id x.")],
    ["merging one into itself", new IncidentMergedIntoItself("Incident x cannot be merged into itself.")],
    ["confirming one with no location", new IncidentWithoutLocation("Incident x has no location.")],
    ["a Layer of an urban area that is not loaded", new LayerAreaNotLoaded("Load it with `pipeline seed`.")],
    ["a Layer with no census loaded", new CensusNotLoaded("Load it with pipeline seed.")],
  ])("prints only the message of %s", (_case, error) => {
    expect(expectedErrorMessage(error)).toBe(error.message);
  });

  it("prints only the message of one that a stage wrapped in its own error", () => {
    const wrapped = new LlmStageError("lost", [], { cause: new Error("lost", { cause: new UsageError("Run it again.") }) });
    expect(expectedErrorMessage(wrapped)).toBe("Run it again.");
  });

  it.each([
    ["an unexpected error", new Error("connection refused")],
    ["an export that does not match the schema", new InvalidExport("does not match")],
    ["something that is not an Error", "boom"],
  ])("leaves %s to surface with its stack trace", (_case, error) => {
    expect(expectedErrorMessage(error)).toBeUndefined();
  });

  it.each([
    ["abc", ["abc", "confirm"]],
    ["abc", ["00000000-0000-0000-0000-000000000000", "merge", "abc"]],
  ])("answers a malformed id with one line, before reaching the database: %s in resolve %j", (malformed, args) => {
    const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
    const env = { ...process.env, DATABASE_URL: "postgres://nobody@localhost:1/none" };

    const { stderr, status } = spawnSync(process.execPath, [main, "resolve", ...args], { env, encoding: "utf8" });

    expect(stderr).toBe(`"${malformed}" is not an Incident's id: copy it whole from the list that pending prints.\n`);
    expect(status).toBe(1);
  });

  it.each([
    ["does not stop a command that does not geocode", ["resolve", "abc", "dismiss"], /^"abc" is not an Incident's id[^\n]+\n$/],
    ["stops one that does with its message alone, before anything else", ["place"], /^PHOTON_URL="nada" must be [^\n]+\n$/],
  ])("a wrong PHOTON_URL %s", (_case, args, message) => {
    const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
    const env = { ...process.env, DATABASE_URL: "postgres://nobody@localhost:1/none", PHOTON_URL: "nada" };

    const { stderr, status } = spawnSync(process.execPath, [main, ...args], { env, encoding: "utf8" });

    expect(stderr).toMatch(message);
    expect(status).toBe(1);
  });

  it("prints a wrong PHOTON_URL's message alone in calibrate-dedup too", () => {
    const calibrate = fileURLToPath(new URL("../src/calibrate-dedup.ts", import.meta.url));
    const env = { ...process.env, DATABASE_URL: "postgres://nobody@localhost:1/none", PHOTON_URL: "nada" };

    const { stderr, status } = spawnSync(process.execPath, [calibrate], { env, encoding: "utf8" });

    expect(stderr).toMatch(/^PHOTON_URL="nada" must be [^\n]+\n$/);
    expect(status).toBe(1);
  });

  it("does not let a wrong backfill budget stop the commands that do not use it", () => {
    const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
    const env = { ...process.env, DATABASE_URL: "postgres://nobody@localhost:1/none", BACKFILL_BUDGET_USD: "10,5" };

    const { stderr, status } = spawnSync(process.execPath, [main, "no-such-command"], { env, encoding: "utf8" });

    expect(stderr).toMatch(/^Unknown command "no-such-command"\. Options: [^\n]+\n$/);
    expect(status).toBe(1);
  });
});
