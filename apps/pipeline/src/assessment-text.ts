import type { AssessmentSummary } from "./incidents/index.ts";

/** What a run of `assess` did, as the CLI prints it. */
export function assessmentText({ assessed, deferred }: AssessmentSummary): string {
  const count = (outcome: string) => assessed.filter((a) => a.outcome === outcome).length;
  const lines = [`Assessed ${assessed.length}: ${count("extracted")} with Incidents, ${count("discarded")} discarded, ${count("filtered_out")} filtered out, ${count("failed")} the model could not answer for.`];
  if (deferred.length > 0) lines.push(`${deferred.length} deferred: the month's model budget is spent.`);
  return lines.join("\n");
}

/** Reads back, from all that `assess` printed, how many Publications it assessed, how many of those the model could not answer for, and how many it left for lack of budget. */
export function assessmentFrom(output: string): { assessed: number; failed: number; deferred: number } | undefined {
  const [, assessed, failed] = /^Assessed (\d+):.* (\d+) the model could not answer for\.$/m.exec(output) ?? [];
  if (assessed === undefined) return undefined;
  return { assessed: Number(assessed), failed: Number(failed), deferred: Number(/^(\d+) deferred:/m.exec(output)?.[1] ?? 0) };
}
