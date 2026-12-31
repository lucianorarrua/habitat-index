/**
 * Says whether `publish:pages` would accept the data exported on this machine, without building or publishing: the date
 * of each file, or what is wrong and an exit code of 1.
 *
 *   node apps/web/scripts/check-data.ts
 */
import { join } from "node:path";
import { checkData, exportedFileText } from "./exported-data.ts";

try {
  for (const exported of checkData(join(import.meta.dirname, "..", "public"), new Date().toISOString())) console.log(exportedFileText(exported));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
