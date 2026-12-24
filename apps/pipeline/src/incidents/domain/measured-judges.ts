/**
 * The duplicate judges whose mistakes were measured on real pairs that no distance tells apart, by their full name:
 * provider, model and prompt version. Such a pair is merged on the words of the notes alone, and a merge cannot be undone,
 * so only these judges are asked about it. The provider counts: the same model behind another one was not measured.
 * So does the use, since each has its own prompt (see `DuplicateJudge`): `pairs` for the usual comparisons, `recall` for
 * the search for a crime of unknown date whatever the dates.
 *
 * Add one only after repeating the sample of docs/calibracion-deduplicacion.md with it, merging no distinct pair of that use.
 */
export const MEASURED_JUDGES = {
  // 2026-12-24: 21 distinct pairs, none merged.
  pairs: ["claude-code/claude-sonnet-5-6@dedup-v5"],
  // 2026-12-24: 15 distinct pairs with an unknown date, none merged. It did merge one of the others: never list it for `pairs`.
  recall: ["claude-code/claude-sonnet-5-6@dedup-v7"],
} as const satisfies Record<string, readonly string[]>;

export type JudgeUse = keyof typeof MEASURED_JUDGES;

export const isMeasuredJudge = (use: JudgeUse, name: string) => (MEASURED_JUDGES[use] as readonly string[]).includes(name);

/** What to tell whoever runs a judge that was not measured for some use, or `undefined` when it was for both. */
export function unmeasuredJudgeWarning(judge: { name: string; recall: { name: string } }): string | undefined {
  const names = { pairs: judge.name, recall: judge.recall.name };
  const unmeasured = (Object.keys(names) as JudgeUse[]).filter((use) => !isMeasuredJudge(use, names[use]));
  if (unmeasured.length === 0) return undefined;
  return (
    `Warning: the duplicate judge ${unmeasured.map((use) => names[use]).join(", ")} was not measured, so Incidents that no distance tells apart are not all compared: some duplicates may stay apart. ` +
    `Measured: ${unmeasured.flatMap((use) => MEASURED_JUDGES[use]).join(", ")} (see docs/calibracion-deduplicacion.md).`
  );
}
