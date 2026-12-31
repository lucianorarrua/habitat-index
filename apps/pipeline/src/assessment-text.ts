import type { AssessmentSummary } from "./incidents/index.ts";

/** What a run of `assess` did, as the CLI prints it. */
export function assessmentText({ assessed, deferred }: AssessmentSummary): string {
  const count = (outcome: string) => assessed.filter((a) => a.outcome === outcome).length;
  const lines = [`Assessed ${assessed.length}: ${count("extracted")} with Incidents, ${count("discarded")} discarded, ${count("filtered_out")} filtered out.`];
  if (deferred.length > 0) lines.push(`${deferred.length} deferred: the month's model budget is spent.`);
  return lines.join("\n");
}

/** Reads back, from all that `assess` printed, how many Publications it assessed and how many it left for lack of budget. */
export function assessmentFrom(output: string): { assessed: number; deferred: number } | undefined {
  const assessed = /^Assessed (\d+):/m.exec(output)?.[1];
  if (assessed === undefined) return undefined;
  return { assessed: Number(assessed), deferred: Number(/^(\d+) deferred:/m.exec(output)?.[1] ?? 0) };
}
