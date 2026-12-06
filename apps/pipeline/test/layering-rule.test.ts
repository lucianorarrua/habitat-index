import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const eslint = new ESLint({ cwd: root });

async function importErrors(file: string, source: string) {
  const [result] = await eslint.lintText(`import "${source}";\n`, { filePath: `${root}/apps/pipeline/src/${file}` });
  return result!.messages.filter((m) => m.ruleId === "no-restricted-imports");
}

describe("pipeline layering rule", () => {
  it.each([
    ["incidents/domain/incident.ts", "../infrastructure/drizzle-repository.ts"],
    ["incidents/application/use-cases.ts", "../infrastructure/file-export-target.ts"],
    ["incidents/application/use-cases.ts", "../../urban-areas/domain/urban-area.ts"],
    ["incidents/domain/incident.ts", "../../urban-areas/domain/ports.ts"],
    ["incidents/application/use-cases.ts", "../../urban-areas/index.ts"],
    ["incidents/domain/incident.ts", "@habitat/db"],
    ["sources/application/use-cases.ts", "../../publications/index.ts"],
    ["publications/domain/ports.ts", "../../http/http-client.ts"],
  ])("in %s rejects importing %s", async (file, source) => {
    expect(await importErrors(file, source)).toHaveLength(1);
  });

  it.each([
    ["incidents/application/use-cases.ts", "../domain/incident.ts"],
    ["incidents/application/use-cases.ts", "../domain/ports.ts"],
    ["incidents/application/use-cases.ts", "@habitat/shared"],
    ["incidents/infrastructure/drizzle-repository.ts", "@habitat/db"],
    ["composition.ts", "./urban-areas/index.ts"],
  ])("in %s allows importing %s", async (file, source) => {
    expect(await importErrors(file, source)).toEqual([]);
  });
});
