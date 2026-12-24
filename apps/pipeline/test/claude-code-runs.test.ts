import { beforeEach, describe, expect, it } from "vitest";
import { assessPublications, claudeCheckedBeforePaying, claudeCodeModels, keywordFilter, type StageSpend } from "../src/incidents/index.ts";
import { answering, fakeClaude, LIMIT_REACHED } from "./fake-claude.ts";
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

beforeEach(async () => {
  allowed = Infinity;
  claude.calls.length = 0;
  await pipeline.loadSources([{ slug: "aire", name: "Aire de Santa Fe", type: "portal", feeds: [] }]);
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

describe("what the backfill already guaranteed", () => {
  it("makes no call once the run no longer holds its lock", async () => {
    const lost = async () => {
      throw new Error("The backfill lost its lock");
    };
    const unlocked = claudeCodeModels({ model: "claude-sonnet-5-6", run: claudeCheckedBeforePaying(lost, claude.run) });

    await expect(unlocked.classifier().classify([{ url: "https://example.com/a", title: null, text: "Robo.", publishedOn: "2026-11-10" }])).rejects.toThrow(/lost its lock/);

    expect(claude.calls).toEqual([]);
  });

  it("starts no other lot once a paid stage has no budget left", async () => {
    const urls = Array.from({ length: 50 }, (_, i) => `https://example.com/${i}`);
    const texts = urls.map((url) => ({ url, title: null, text: "Robo en un kiosco.", publishedOn: "2026-11-10" }));
    const paid = { ...models.extractor(), lot: undefined, maxCostUsd: () => 1 };
    const spent = { affordable: async <T>(items: T[], cost: (item: T) => number) => items.filter((item) => cost(item) === 0), record: async () => {} };
    const repo = { unassessed: async () => texts, save: async () => {} } as never;

    const { assessed, deferred } = await assessPublications(repo, spent, {
      filter: keywordFilter(),
      classifier: models.classifier(),
      extractor: paid,
      judge: models.judge(),
    })(urls);

    expect(assessed).toEqual([]);
    expect(deferred).toEqual(urls);
    expect(claude.calls).toHaveLength(20);
  });
});
