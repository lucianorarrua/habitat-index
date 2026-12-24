import {
  callFailure,
  type Classification,
  type DuplicateJudge,
  type DuplicateQuestion,
  type DuplicateVerdict,
  type DiscardReason,
  type IncidentDraft,
  type IncidentExtractor,
  LlmStageError,
  MEASURED_JUDGES,
  type LlmUsage,
  type PairJudge,
  type PublicationClassifier,
  type PublicationFilter,
  type PublicationText,
} from "../src/incidents/index.ts";

/** What the fake models answer for one Publication, keyed by a word its text contains. */
type Script = {
  passes?: boolean;
  discardReason?: DiscardReason;
  incidents?: Partial<IncidentDraft>[];
  /** The extractor's call for this Publication is paid for but its answer is unusable, for this reason. */
  extractionFails?: string;
  /** The provider is down when the classifier reaches this Publication: the calls before it were paid. */
  outage?: boolean;
};

/** A draft with every field filled the way a careful extractor would, so a test only states what it is about. */
export function draft(overrides: Partial<IncidentDraft> = {}): IncidentDraft {
  return {
    crimeType: "robo_con_arma",
    occurredOn: null,
    daysBeforePublication: 0,
    dateApproximate: false,
    undatedPast: false,
    locationText: "Bv. Gálvez y Rivadavia",
    localityHint: "Santa Fe",
    neighborhood: "Candioti",
    locationPrecision: "intersection",
    title: "Robo a mano armada en un kiosco",
    vehicle: null,
    gunshotWound: false,
    domestic: false,
    drugSalePoint: false,
    unconfirmedCause: false,
    ruledOut: false,
    ...overrides,
  };
}

/**
 * Fake LLM stages: each Publication gets the answers scripted for the first key its text contains (ignoring case);
 * unscripted Publications pass the filter and report no crime. The duplicate judge answers `unsure`
 * unless a test sets its verdict with `judgeSays`. Every model call costs `costPerCall` USD, and the
 * Publications each stage saw (and the pairs of titles the judge was asked about, with their distances) are recorded.
 * `seen.recalls` has only those asked with their notes, which `seen.judge` has too.
 * The judge goes by the names of a measured one unless told otherwise, so that it is asked about every pair.
 */
export function fakeLlm({ costPerCall = 0.001, judgeName = MEASURED_JUDGES.pairs[0], recallName = MEASURED_JUDGES.recall[0] }: { costPerCall?: number; judgeName?: string; recallName?: string } = {}) {
  const scripts = new Map<string, Script>();
  const seen = { filter: [] as string[], classify: [] as string[], extract: [] as string[], judge: [] as [string, string][], distances: [] as (number | null)[], recalls: [] as { titles: [string, string]; excerpts: (string | null)[] }[] };
  let cost = costPerCall;
  let judgeDown = false;
  let meanwhile: (() => Promise<unknown>) | undefined;
  let verdict: DuplicateVerdict | ((a: string, b: string) => DuplicateVerdict) = "unsure";

  const scriptOf = (publication: PublicationText) =>
    [...scripts].find(([key]) => publication.text.toLowerCase().includes(key.toLowerCase()))?.[1] ?? {};
  const usage = (model: string, calls: number): LlmUsage[] =>
    Array.from({ length: calls }, () => ({ model, inputTokens: 1000, outputTokens: 100, costUsd: cost }));

  const maxCostUsd = () => cost;

  const filter: PublicationFilter = {
    name: "fake-filter",
    maxCostUsd: () => 0,
    async filter(publications) {
      seen.filter.push(...publications.map((p) => p.url));
      return { answers: publications.map((p) => ({ passes: scriptOf(p).passes ?? true })), usage: [] };
    },
  };
  const classifier: PublicationClassifier = {
    name: "fake/classifier",
    maxCostUsd,
    async classify(publications) {
      seen.classify.push(...publications.map((p) => p.url));
      const down = publications.findIndex((p) => scriptOf(p).outage);
      if (down >= 0) throw new LlmStageError("provider outage", usage("fake/classifier", down));
      const answers = publications.map((p): Classification => {
        const { discardReason, incidents } = scriptOf(p);
        if (discardReason || !incidents) return { reportsIncident: false, discardReason: discardReason ?? "not_crime" };
        return { reportsIncident: true };
      });
      return { answers, usage: usage("fake/classifier", publications.length) };
    },
  };
  const extractor: IncidentExtractor = {
    name: "fake/extractor@test-v1",
    maxCostUsd,
    async extract(publications) {
      seen.extract.push(...publications.map((p) => p.url));
      const answers = publications.map((p) => {
        const { extractionFails } = scriptOf(p);
        if (extractionFails) return callFailure(extractionFails);
        const incidents = (scriptOf(p).incidents ?? []).map(draft);
        return { incidents, discardReason: incidents.length === 0 ? ("no_locatable_incident" as const) : null };
      });
      return { answers, usage: usage("fake/extractor", publications.length) };
    },
  };

  const pairJudge = <Q extends DuplicateQuestion>(name: string, onAsked: (questions: Q[]) => void): PairJudge<Q> => ({
    name,
    maxCostUsd,
    async judge(questions) {
      onAsked(questions);
      seen.judge.push(...questions.map(({ a, b }): [string, string] => [a.title ?? "", b.title ?? ""]));
      seen.distances.push(...questions.map((question) => question.distanceMeters));
      const other = meanwhile;
      meanwhile = undefined;
      await other?.();
      if (judgeDown) return { answers: questions.map(() => callFailure("provider outage")), usage: [] };
      return { answers: questions.map(({ a, b }) => ({ verdict: typeof verdict === "function" ? verdict(a.title ?? "", b.title ?? "") : verdict })), usage: usage("fake/judge", questions.length) };
    },
  });
  const judge: DuplicateJudge = {
    ...pairJudge(judgeName, () => {}),
    recall: pairJudge(recallName, (questions) =>
      seen.recalls.push(...questions.map(({ a, b }) => ({ titles: [a.title ?? "", b.title ?? ""] as [string, string], excerpts: [a.excerpt, b.excerpt] }))),
    ),
  };

  return {
    stages: { filter, classifier, extractor, judge },
    seen,
    script(key: string, script: Script) {
      scripts.set(key, script);
    },
    /** Sets what the duplicate judge answers from now on, the same for every pair or by the pair's titles. */
    judgeSays(answer: DuplicateVerdict | ((a: string, b: string) => DuplicateVerdict)) {
      verdict = answer;
    },
    /** From now on the duplicate judge answers nothing usable. */
    judgeFails() {
      judgeDown = true;
    },
    /** Runs `work` in the middle of the judge's next call, as another process would. */
    onceJudging(work: () => Promise<unknown>) {
      meanwhile = work;
    },
    /** Changes what each later model call costs. */
    costEachCall(usd: number) {
      cost = usd;
    },
    reset() {
      scripts.clear();
      cost = costPerCall;
      verdict = "unsure";
      judgeDown = false;
      meanwhile = undefined;
      for (const list of Object.values(seen)) list.length = 0;
    },
  };
}

export type FakeLlm = ReturnType<typeof fakeLlm>;
