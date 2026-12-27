import type { FeedReport } from "./sources/index.ts";

const MARK = { ok: "  ", warning: "! ", failure: "X " };

/** A feed's report as the CLI prints it: its status and, below, each finding, the ones to look at marked. */
export function feedReportText({ source, url, status, findings }: FeedReport): string {
  const lines = findings.map((finding) => `  ${MARK[finding.status]}${finding.scope === "history" ? "history " : ""}${finding.check}: ${finding.message}`);
  return [`${status.toUpperCase()} ${source} ${url}`, ...lines].join("\n");
}

/** How many feeds ended each way. */
export function checkSummaryText(reports: FeedReport[]): string {
  const count = (status: FeedReport["status"]) => reports.filter((report) => report.status === status).length;
  return `${reports.length} feeds: ${count("ok")} ok, ${count("warning")} warning, ${count("failure")} failure.`;
}
