import { createHash } from "node:crypto";
import { type Db, schema, sql } from "@habitat/db";
import type { DuplicateQuestion, DuplicateVerdict } from "../domain/placement.ts";
import { type DuplicateJudge, isCallFailure, type PairJudge } from "../domain/ports.ts";
import { duplicatePrompt, recallPrompt } from "./llm/prompts.ts";

const { duplicateVerdicts } = schema;

/** The same pair, whichever comes first, asked of the same model with the same prompt and data. */
function questionHash<Q extends DuplicateQuestion>(judge: string, promptOf: (question: Q) => string, question: Q): string {
  const [asked] = [promptOf(question), promptOf({ ...question, a: question.b, b: question.a })].sort();
  return createHash("sha256").update(`${judge}\n${asked}`).digest("hex");
}

/**
 * A duplicate judge that keeps its verdicts, so that comparing Incidents again asks only about what changed, and gives
 * the same answer about the rest. An answer it could not use is not kept.
 */
export const rememberingJudge = (db: Db, judge: DuplicateJudge): DuplicateJudge => ({
  ...remembering(db, judge, duplicatePrompt),
  recall: remembering(db, judge.recall, recallPrompt),
  doubts: remembering(db, judge.doubts, recallPrompt),
});

function remembering<Q extends DuplicateQuestion>(db: Db, judge: PairJudge<Q>, promptOf: (question: Q) => string): PairJudge<Q> {
  const hashOf = (question: Q) => questionHash(judge.name, promptOf, question);
  const verdictOf = async (question: Q) => {
    const [row] = await db
      .select({ verdict: duplicateVerdicts.verdict })
      .from(duplicateVerdicts)
      .where(sql`${duplicateVerdicts.questionHash} = ${hashOf(question)}`);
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
          .values({ questionHash: hashOf(asked[i]!), judge: judge.name, verdict: answer.verdict })
          .onConflictDoNothing();
      }
      const fresh = answers[Symbol.iterator]();
      return { answers: known.map((verdict) => (verdict ? { verdict } : fresh.next().value!)), usage };
    },
  };
}
