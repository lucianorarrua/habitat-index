import type { FeedScanReport } from "./jobs.ts";

/** What a run of `scan` did with each feed, as the CLI prints it: a line per feed that starts with its outcome, and how to repeat the ones left short. */
export function scanReportText(feeds: FeedScanReport[]): string {
  const lines = feeds.map((feed) => `${feed.outcome.padEnd("stopped_short".length)}  ${feed.feedUrl}${feed.outcome === "failed" ? ` (${feed.error})` : ""}`);
  const short = feeds.filter(({ outcome }) => outcome !== "reached_end");
  if (short.length > 0) {
    lines.push(
      "These did not reach the end, so their date did not move. Scan them again, one by one, until they say reached_end:",
      ...short.map(({ feedUrl }) => `  scan '${feedUrl}'`),
    );
  }
  return lines.join("\n");
}

/** Reads back, from all that `scan` printed, how the scan of each feed ended. Of an error with several lines, only the first. */
export function scanReportFrom(output: string): FeedScanReport[] {
  return [...output.matchAll(/^(reached_end|stopped_short|failed) +(\S+)(?: \((.*?)\)?)?$/gm)].map(([, outcome, feedUrl, error]) =>
    outcome === "failed" ? { feedUrl: feedUrl!, outcome, error: error ?? "" } : { feedUrl: feedUrl!, outcome: outcome as "reached_end" | "stopped_short" },
  );
}
