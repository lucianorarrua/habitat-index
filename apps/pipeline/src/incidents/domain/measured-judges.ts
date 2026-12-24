/**
 * The duplicate judges whose mistakes were measured on real pairs that no distance tells apart, by their full name:
 * provider, model and prompt version. Such a pair is merged on the words of the notes alone, and a merge cannot be undone,
 * so only these judges are asked about it. The provider counts: the same model behind another one was not measured.
 *
 * Add one only after repeating the sample of docs/calibracion-deduplicacion.md with it, merging no distinct pair.
 */
export const MEASURED_JUDGES: readonly string[] = [
  // 2026-12-24: 21 distinct pairs, none merged.
  "claude-code/claude-sonnet-5-6@dedup-v5",
];

export const isMeasuredJudge = (name: string) => MEASURED_JUDGES.includes(name);

/** What to tell whoever runs a judge that was not measured, or `undefined` when it was. */
export const unmeasuredJudgeWarning = (name: string): string | undefined =>
  isMeasuredJudge(name)
    ? undefined
    : `Warning: the duplicate judge ${name} was not measured, so Incidents that no distance tells apart are not all compared: some duplicates may stay apart. ` +
      `Measured: ${MEASURED_JUDGES.join(", ")} (see docs/calibracion-deduplicacion.md).`;
