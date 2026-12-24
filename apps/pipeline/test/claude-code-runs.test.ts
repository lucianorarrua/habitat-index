import { beforeEach, describe, expect, it } from "vitest";
import { claudeCheckedBeforePaying, claudeCodeModels, keywordFilter, type StageSpend } from "../src/incidents/index.ts";
import { answering, fakeClaude, LIMIT_REACHED } from "./fake-claude.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";

const history = { since: "2024-12-01T03:00:00.000Z", until: "2026-12-01T03:00:00.000Z" };

/** Calls the subscription still allows before it says its limit was reached. */
let allowed = Infinity;
const claude = fakeClaude((input) => {
  if (allowed-- <= 0) return LIMIT_REACHED;
  return answering(input.includes("arte") ? { reportsIncident: false, discardReason: "not_crime" } : { reportsIncident: true, discardReason: null, incidents: [], verdict: "unsure" });
});
const models = claudeCodeModels({ model: "claude-sonnet-5-6", run: claude.run });
const pipeline = usePipeline({
  llm: { filter: keywordFilter(), classifier: models.classifier(), extractor: models.extractor(), judge: models.judge() },
  history,
});

const loadAire = () => pipeline.loadSources([{ slug: "aire", name: "Aire de Santa Fe", type: "portal", feeds: [] }]);

beforeEach(async () => {
  allowed = Infinity;
  claude.calls.length = 0;
  await loadAire();
});

/** Stores `count` Publications a minute apart, all passing the keyword filter. */
async function publish(count: number, publishedAt: string, body = "Robo de una obra de arte.") {
  for (let i = 0; i < count; i++) {
    const at = new Date(Date.parse(publishedAt) + i * 60_000).toISOString();
    await pipeline.storePublication({ url: `https://example.com/${publishedAt.slice(0, 10)}-${i}`, sourceSlug: "aire", title: "Robo", publishedAt: at, content: `<article><p>${body}</p></article>` });
  }
}

describe("a subscription that reaches its limit", () => {
  it("stops the backfill with what was assessed saved and nothing failed, and the next run goes on from there", async () => {
    await publish(50, "2026-11-10T15:00:00.000Z");
    allowed = 30;
    let used: StageSpend[] = [];

    await expect(pipeline.backfill({ onUsed: (stages) => (used = stages) })).rejects.toThrow(/session limit · resets 3:45pm/);

    // The first lot of 20 was finished; the second was cut.
    expect((await pipeline.backfillSummary()).total).toMatchObject({ publications: 50, waiting: 30, discarded: 20, failed: 0 });
    expect(used).toMatchObject([{ stage: "classify", model: "claude-sonnet-5-6", calls: 30, costUsd: 0 }]);

    allowed = Infinity;
    expect(await pipeline.backfill()).toMatchObject({ assessed: 30, deferred: 0 });
    expect((await pipeline.backfillSummary()).total).toMatchObject({ waiting: 0, discarded: 50, failed: 0 });
  });

  it("stops assess the same way", async () => {
    await publish(25, "2026-12-10T15:00:00.000Z");
    allowed = 22;

    await expect(pipeline.assessPending(25)).rejects.toThrow(/session limit/);

    allowed = Infinity;
    const { assessed } = await pipeline.assessPending(25);
    expect(assessed.map(({ outcome }) => outcome)).toEqual(Array(5).fill("discarded"));
  });
});

describe("the lock and the budget", () => {
  it("makes no call once the run no longer holds its lock", async () => {
    const lost = async () => {
      throw new Error("The backfill lost its lock");
    };
    const unlocked = claudeCodeModels({ model: "claude-sonnet-5-6", run: claudeCheckedBeforePaying(lost, claude.run) });

    await expect(unlocked.classifier().classify([{ url: "https://example.com/a", title: null, text: "Robo.", publishedOn: "2026-11-10" }])).rejects.toThrow(/lost its lock/);

    expect(claude.calls).toEqual([]);
  });

  describe("with an extractor that is paid for", () => {
    const paid = fakeLlm({ costPerCall: 9 });
    const mixed = usePipeline({
      llm: { filter: keywordFilter(), classifier: models.classifier(), extractor: paid.stages.extractor, judge: models.judge() },
      history,
      backfillBudgetUsd: 50,
    });
    // This harness emptied the database again.
    beforeEach(loadAire);

    it("starts no other lot once the budget is spent", async () => {
      await publish(50, "2026-11-10T15:00:00.000Z", "Robo en un kiosco.");

      // Five extractions fit in the 47 USD not kept for the judge.
      expect(await mixed.backfill()).toMatchObject({ assessed: 5, deferred: 45 });
      expect(claude.calls).toHaveLength(20);
    });
  });
});
