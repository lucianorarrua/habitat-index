import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const raiz = fileURLToPath(new URL("../../..", import.meta.url));
const eslint = new ESLint({ cwd: raiz });

async function erroresAlImportar(archivo: string, origen: string) {
  const [resultado] = await eslint.lintText(`import "${origen}";\n`, { filePath: `${raiz}/apps/pipeline/src/${archivo}` });
  return resultado!.messages.filter((m) => m.ruleId === "no-restricted-imports");
}

describe("regla de capas del pipeline", () => {
  it.each([
    ["hechos/domain/hecho.ts", "../infrastructure/repositorio-drizzle.ts"],
    ["hechos/application/casos-de-uso.ts", "../infrastructure/destino-archivos.ts"],
    ["hechos/application/casos-de-uso.ts", "../../nucleos/domain/nucleo-urbano.ts"],
    ["hechos/domain/hecho.ts", "../../nucleos/application/puertos.ts"],
    ["hechos/application/casos-de-uso.ts", "../../nucleos/index.ts"],
    ["hechos/domain/hecho.ts", "@habitat/db"],
  ])("en %s rechaza importar %s", async (archivo, origen) => {
    expect(await erroresAlImportar(archivo, origen)).toHaveLength(1);
  });

  it.each([
    ["hechos/application/casos-de-uso.ts", "../domain/hecho.ts"],
    ["hechos/application/casos-de-uso.ts", "@habitat/shared"],
    ["hechos/infrastructure/repositorio-drizzle.ts", "@habitat/db"],
    ["composicion.ts", "./nucleos/index.ts"],
  ])("en %s permite importar %s", async (archivo, origen) => {
    expect(await erroresAlImportar(archivo, origen)).toEqual([]);
  });
});
