import { expectedErrorMessage } from "./cli-errors.ts";
import { createSourceCheck } from "./composition.ts";
import { fetchHttpClient } from "./http/http-client.ts";
import { retrying } from "./http/retrying.ts";
import { keywordFilter } from "./incidents/index.ts";
import { checkRequestFrom } from "./settings.ts";
import { checkSummaryText, feedReportText } from "./source-check-text.ts";
import { GRAN_SANTA_FE_CHECK_SETTINGS, GRAN_SANTA_FE_HISTORY, GRAN_SANTA_FE_SOURCES } from "./sources/index.ts";

/**
 * Checks that every configured feed still gives what it should, against the real sites and at one request per second to
 * each. An entry point apart from `main.ts` because it needs neither the database nor the models, and so cannot touch
 * them. It fails when some feed does; a warning is for a person to look at.
 *
 *   pnpm -F @habitat/pipeline check-sources [--history] [--source lt10]
 */
try {
  const { history, source } = checkRequestFrom(process.argv.slice(2), GRAN_SANTA_FE_SOURCES.map(({ slug }) => slug));
  const check = createSourceCheck({ http: retrying(fetchHttpClient()), filter: keywordFilter(), settings: GRAN_SANTA_FE_CHECK_SETTINGS });
  const reports = await check(
    GRAN_SANTA_FE_SOURCES.filter(({ slug }) => source === undefined || slug === source),
    { historySince: history ? GRAN_SANTA_FE_HISTORY.since : undefined, onReport: (report) => console.log(`${feedReportText(report)}\n`) },
  );
  console.log(checkSummaryText(reports));
  if (reports.some(({ status }) => status === "failure")) process.exitCode = 1;
} catch (error) {
  const message = expectedErrorMessage(error);
  if (message === undefined) throw error;
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
