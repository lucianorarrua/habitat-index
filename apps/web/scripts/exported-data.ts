import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { dayOf, incidentExportSchema, urbanAreaExportSchema } from "@habitat/shared";
import { parseHousingCostLayer } from "../src/housing-cost-layer.ts";
import { parseSecurityLayer } from "../src/security-layer.ts";
import { DATA, HOUSING_COST_DATA } from "./site-files.ts";

/** A stale export fails once per Incident: the start of the error is enough. */
const MAX_DETAIL = 500;

/** The housing cost Layer as it can be published: only one made with real listings, whatever other sources there come to be. */
function publishableHousingCostLayer(content: unknown) {
  const layer = parseHousingCostLayer(content);
  if (layer.listingSource !== "property_search") throw new Error("it was made with made-up listings, to develop with. Delete it, or export it again from real ones");
  return layer;
}

/** How the web reads each exported file. */
const PARSERS: Record<(typeof DATA)[number] | typeof HOUSING_COST_DATA, (content: unknown) => { generatedAt: string }> = {
  "data/gran-santa-fe/incidents.json": (content) => incidentExportSchema.parse(content),
  "data/gran-santa-fe/security-layer.json": parseSecurityLayer,
  "data/gran-santa-fe/urban-area.json": (content) => urbanAreaExportSchema.parse(content),
  [HOUSING_COST_DATA]: publishableHousingCostLayer,
};

/**
 * The exported files under `directory`, which is `public/`, and the date of each. Fails unless the web can read them all
 * and they can be public. Only that of the housing cost Layer may be missing.
 */
export function checkData(directory: string): { file: string; exportedOn: string }[] {
  const missing = DATA.filter((file) => !existsSync(join(directory, file)));
  if (missing.length > 0) {
    throw new Error(
      `The exported data is missing, so nothing was published:\n${missing.map((file) => `  apps/web/public/${file}`).join("\n")}\nExport it with \`pnpm -F @habitat/pipeline pipeline export\`.`,
    );
  }
  const files: (keyof typeof PARSERS)[] = existsSync(join(directory, HOUSING_COST_DATA)) ? [...DATA, HOUSING_COST_DATA] : [...DATA];
  return files.map((file) => {
    try {
      const { generatedAt } = PARSERS[file](JSON.parse(readFileSync(join(directory, file), "utf8")));
      return { file, exportedOn: dayOf(generatedAt) };
    } catch (cause) {
      const detail = (cause instanceof Error ? cause.message : String(cause)).slice(0, MAX_DETAIL);
      throw new Error(`apps/web/public/${file} cannot be published, so nothing was: ${detail}`, { cause });
    }
  });
}
