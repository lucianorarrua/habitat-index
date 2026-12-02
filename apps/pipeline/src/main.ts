import { fileURLToPath } from "node:url";
import { connect, migrate } from "@habitat/db";
import { createPipeline } from "./composition.ts";
import { GRAN_SANTA_FE } from "./urban-areas/index.ts";

const EXPORT_DIRECTORY = fileURLToPath(new URL("../../web/public/data", import.meta.url));

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is missing (see .env in the repo root).");

const { db, close } = connect(url);
const pipeline = createPipeline(db, { exportDirectory: () => EXPORT_DIRECTORY });

const commands: Record<string, () => Promise<void>> = {
  migrate: () => migrate(db),
  /** Loads the Gran Santa Fe urban area and, when there are no Incidents, seeds one in downtown Santa Fe. */
  async seed() {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    if (!(await pipeline.hasIncidents())) {
      await pipeline.recordIncident({
        crimeType: "robo_con_arma",
        occurredOn: "2025-09-23",
        coordinates: { longitude: -60.7077, latitude: -31.6403 },
      });
    }
  },
  async export() {
    const { incidents } = await pipeline.exportIncidents(GRAN_SANTA_FE.slug);
    console.log(`Exported ${incidents.length} Incidents of ${GRAN_SANTA_FE.slug} to ${EXPORT_DIRECTORY}`);
  },
  async setup() {
    await commands.migrate!();
    await commands.seed!();
    await commands.export!();
  },
};

const name = process.argv[2] ?? "";
const command = commands[name];
try {
  if (!command) throw new Error(`Unknown command "${name}". Options: ${Object.keys(commands).join(", ")}`);
  await command();
} finally {
  await close();
}
