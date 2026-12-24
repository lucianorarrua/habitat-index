import { createHash } from "node:crypto";
import { type Db, schema, sql } from "@habitat/db";
import type { DuplicateQuestion, DuplicateVerdict } from "../domain/placement.ts";
import { type DuplicateJudge, isCallFailure } from "../domain/ports.ts";
import { duplicatePrompt } from "./llm/prompts.ts";

const { duplicateVerdicts } = schema;

/** The same pair, whichever comes first, asked of the same model with the same prompt and data. */
function questionHash(judge: string, { a, b, distanceMeters }: DuplicateQuestion): string {
  const [asked] = [duplicatePrompt({ a, b, distanceMeters }), duplicatePrompt({ a: b, b: a, distanceMeters })].sort();
  return createHash("sha256").update(`${judge}\n${asked}`).digest("hex");
}

/**
 * A duplicate judge that keeps its verdicts, so that comparing Incidents again asks only about what changed, and gives
 * the same answer about the rest. An answer it could not use is not kept.
 */
export function rememberingJudge(db: Db, judge: DuplicateJudge): DuplicateJudge {
  const verdictOf = async (question: DuplicateQuestion) => {
    const [row] = await db
      .select({ verdict: duplicateVerdicts.verdict })
      .from(duplicateVerdicts)
      .where(sql`${duplicateVerdicts.questionHash} = ${questionHash(judge.name, question)}`);
    return row?.verdict as DuplicateVerdict | undefined;
  };
  return {
    name: judge.name,
    maxCostUsd: judge.maxCostUsd,
    async alreadyPaid(questions) {
      const paid = await judge.alreadyPaid?.(questions);
      return Promise.all(questions.map(async (question, i) => paid?.[i] || (await verdictOf(question)) !== undefined));
    },
    async judge(questions, record) {
      const known = await Promise.all(questions.map(verdictOf));
      const asked = questions.filter((_, i) => known[i] === undefined);
      const { answers, usage } = asked.length > 0 ? await judge.judge(asked, record) : { answers: [], usage: [] };
      for (const [i, answer] of answers.entries()) {
        if (isCallFailure(answer)) continue;
        await db
          .insert(duplicateVerdicts)
          .values({ questionHash: questionHash(judge.name, asked[i]!), judge: judge.name, verdict: answer.verdict })
          .onConflictDoNothing();
      }
      const fresh = answers[Symbol.iterator]();
      return { answers: known.map((verdict) => (verdict ? { verdict } : fresh.next().value!)), usage };
    },
  };
}
