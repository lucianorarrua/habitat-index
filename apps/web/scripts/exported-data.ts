import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { dayOf, type HousingCostLayerExport, incidentExportSchema, type SecurityLayerExport, urbanAreaExportSchema } from "@habitat/shared";
import { parseHousingCostLayer } from "../src/housing-cost-layer.ts";
import { parseSecurityLayer } from "../src/security-layer.ts";
import { DATA, HOUSING_COST_DATA } from "./site-files.ts";

/** A stale export fails once per Incident: the start of the error is enough. */
const MAX_DETAIL = 500;

/** What the schema says of a file in another format, without what else fails because of it. */
const outdatedMessage = (cause: unknown): string | undefined =>
  (cause as { issues?: { path: PropertyKey[]; message: string }[] }).issues?.find(({ path }) => path[0] === "version")?.message;

/** How many months after the one of their listings prices can still be published. */
const PRICES_VALID_MONTHS = 3;

/** Months counted from year 0, to subtract them across years; takes "2026-12" or a day in it. */
function monthNumber(date: string): number {
  const [year, month] = date.split("-").map(Number) as [number, number];
  return year * 12 + month;
}

/**
 * The housing cost Layer as it can be published: only one made with real listings, whatever other sources there come to
 * be, and whose prices have not expired at the instant `now`.
 */
function publishableHousingCostLayer(content: unknown, now: string) {
  const layer = parseHousingCostLayer(content);
  if (layer.listingSource !== "property_search") throw new Error("it was made with made-up listings, to develop with. Delete it, or export it again from real ones");
  if (monthNumber(dayOf(now)) - monthNumber(layer.month) > PRICES_VALID_MONTHS) {
    throw new Error(
      `its prices are from ${layer.month}, and they can only be published until ${PRICES_VALID_MONTHS} months later. Compute them again from new listings with \`pnpm -F @habitat/pipeline pipeline housing-cost <file>\`, or delete the file to publish only the security Layer`,
    );
  }
  return layer;
}

const SECURITY_DATA = "data/gran-santa-fe/security-layer.json";

/** What both Layers have to be computed over, Cell by Cell, for the web to cross them. */
const gridOf = ({ parameters: { h3Resolution, neighborRingWeights, minDwellingsPerKm2 } }: Pick<SecurityLayerExport | HousingCostLayerExport, "parameters">) =>
  JSON.stringify([h3Resolution, neighborRingWeights, minDwellingsPerKm2]);

/** The dates the web shows, in the files that carry one: see their schemas. */
type DataDates = { scannedOn?: string | null; readOn?: string };
type ExportedFile = { file: string; exportedOn: string } & DataDates;

/** How the web reads each exported file. */
const PARSERS: Record<(typeof DATA)[number] | typeof HOUSING_COST_DATA, (content: unknown, now: string) => { generatedAt: string } & DataDates> = {
  "data/gran-santa-fe/incidents.json": (content) => incidentExportSchema.parse(content),
  [SECURITY_DATA]: parseSecurityLayer,
  "data/gran-santa-fe/urban-area.json": (content) => urbanAreaExportSchema.parse(content),
  [HOUSING_COST_DATA]: publishableHousingCostLayer,
};

/**
 * The exported files under `directory`, which is `public/`, and the dates of each. Fails unless the web can read them all
 * and they can be public at the instant `now`. Only that of the housing cost Layer may be missing.
 */
export function checkData(directory: string, now: string): ExportedFile[] {
  const missing = DATA.filter((file) => !existsSync(join(directory, file)));
  if (missing.length > 0) {
    throw new Error(
      `The exported data is missing, so nothing was published:\n${missing.map((file) => `  apps/web/public/${file}`).join("\n")}\nExport it with \`pnpm -F @habitat/pipeline pipeline export\`.`,
    );
  }
  const files: (keyof typeof PARSERS)[] = existsSync(join(directory, HOUSING_COST_DATA)) ? [...DATA, HOUSING_COST_DATA] : [...DATA];
  return files.map((file) => {
    try {
      const content: unknown = JSON.parse(readFileSync(join(directory, file), "utf8"));
      const { generatedAt, scannedOn, readOn } = PARSERS[file](content, now);
      if (file === HOUSING_COST_DATA && gridOf(parseHousingCostLayer(content)) !== gridOf(parseSecurityLayer(JSON.parse(readFileSync(join(directory, SECURITY_DATA), "utf8"))))) {
        throw new Error(
          "it was computed over another grid than the security Layer, so the two cannot be crossed. Compute it again with `pnpm -F @habitat/pipeline pipeline housing-cost <file>`, or delete the file to publish only the security Layer",
        );
      }
      return { file, exportedOn: dayOf(generatedAt), scannedOn, readOn };
    } catch (cause) {
      const detail = (outdatedMessage(cause) ?? (cause instanceof Error ? cause.message : String(cause))).slice(0, MAX_DETAIL);
      throw new Error(`apps/web/public/${file} cannot be published, so nothing was: ${detail}`, { cause });
    }
  });
}

/** A file and its dates, as `publish:pages` prints them. */
export function exportedFileText({ file, exportedOn, scannedOn, readOn }: ExportedFile): string {
  const parts = [`${file}: exported on ${exportedOn}`];
  if (scannedOn) parts.push(`scannedOn ${scannedOn}`);
  if (scannedOn === null) parts.push("scannedOn not known: some feed has no scan that reached the end, so the web will not show it");
  if (readOn) parts.push(`readOn ${readOn}`);
  return parts.join(", ");
}
