import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { expectedErrorMessage, UsageError } from "../src/cli-errors.ts";
import { IncidentNotFound, IncidentWithoutLocation, InvalidExport, LlmStageError } from "../src/incidents/index.ts";

describe("the CLI's handling of a failed command", () => {
  it.each([
    ["a usage error", new UsageError("Usage: resolve <id> confirm")],
    ["an unknown Incident", new IncidentNotFound("No Incident has the id x.")],
    ["confirming one with no location", new IncidentWithoutLocation("Incident x has no location.")],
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

  it("does not let a wrong backfill budget stop the commands that do not use it", () => {
    const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
    const env = { ...process.env, DATABASE_URL: "postgres://nobody@localhost:1/none", BACKFILL_BUDGET_USD: "10,5" };

    const { stderr, status } = spawnSync(process.execPath, [main, "no-such-command"], { env, encoding: "utf8" });

    expect(stderr).toMatch(/^Unknown command "no-such-command"\. Options: [^\n]+\n$/);
    expect(status).toBe(1);
  });
});
