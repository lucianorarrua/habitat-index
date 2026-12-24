import { tmpdir } from "node:os";
import { connect, sql } from "@habitat/db";
import { PgBoss } from "pg-boss";
import { beforeEach, describe, expect, it } from "vitest";
import { UsageError } from "../src/cli-errors.ts";
import { createPipeline } from "../src/composition.ts";
import { anthropicModels, anthropicSentBatches, drizzleBatchJournal, keywordFilter, UnconfirmedBatch } from "../src/incidents/index.ts";
import { testDatabaseUrl } from "./env.ts";
import { fakeBatchApi } from "./fake-batch-api.ts";
import { fakeHttp } from "./fake-http.ts";
import { draft } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";

const history = { since: "2024-12-01T03:00:00.000Z", until: "2026-12-01T03:00:00.000Z" };
const api = fakeBatchApi();

/** The backfill as one process runs it: its own connection, with the batches and the journal the others see. */
function startProcess({ budgetUsd = 10, classifier = "claude-haiku-5-5" } = {}) {
  const url = testDatabaseUrl();
  const { db } = connect(url);
  const options = { transport: api.transport, apiKey: () => "test-key", pollIntervalMs: 0, journal: drizzleBatchJournal(db, "backfill") };
  const batched = (model: string) => anthropicModels({ ...options, model, batch: true });
  const pipeline = createPipeline(db, {
    exportDirectory: tmpdir,
    http: fakeHttp().client,
    jobs: new PgBoss({ connectionString: url, schedule: false, supervise: false }),
    llm: {
      filter: keywordFilter(),
      classifier: batched(classifier).classifier(),
      extractor: batched("claude-sonnet-5-5").extractor(),
      judge: batched("claude-haiku-5-5").judge(),
      batches: anthropicSentBatches(options),
    },
    geocoders: [],
    history,
    backfillBudgetUsd: () => budgetUsd,
  });
  // Its connections drop at once, as when a process dies.
  return Object.assign(pipeline, { kill: () => db.$client.end({ timeout: 0 }) });
}

/** One run in a process of its own. */
async function backfill(options?: Parameters<typeof startProcess>[0]) {
  const run = startProcess(options);
  try {
    return await run.backfill();
  } finally {
    await run.kill();
  }
}

/** Runs until the API is asked for `path`, and then dies: it hears no answer and gets to do nothing more. */
async function backfillKilledAt(path: string) {
  const run = startProcess();
  await new Promise<void>((reached) => {
    api.intercept(({ url }) => {
      if (!url.endsWith(path)) return undefined;
      reached();
      return new Promise<never>(() => {});
    });
    void run.backfill().catch(() => {});
  });
  await run.kill();
  api.intercept(() => undefined);
}

const pipeline = usePipeline({ history });

beforeEach(async () => {
  api.reset();
  await pipeline.loadSources([{ slug: "aire", name: "Aire de Santa Fe", type: "portal", feeds: [] }]);
});

/** Stores Publications an hour apart, the newest first; the keyword filter drops one in `everyFiltered`. */
async function publish(count: number, everyFiltered = Infinity, from = 0) {
  for (let i = from; i < from + count; i++) {
    const body = (i + 1) % everyFiltered === 0 ? "Una muestra de arte" : "Un robo";
    await pipeline.storePublication({
      url: `https://example.com/${i}`,
      sourceSlug: "aire",
      title: `Nota ${i}`,
      publishedAt: new Date(Date.parse("2026-06-01T00:00:00Z") - i * 3_600_000).toISOString(),
      content: `<article><p>${body} n${i}.</p></article>`,
    });
  }
}

const callsRecorded = async () => {
  const spend = await pipeline.spendByStage();
  expect(spend.every(({ budget }) => budget === "backfill")).toBe(true);
  return spend.reduce((total, { calls }) => total + calls, 0);
};

/** Every request was charged once and recorded once, and no two batches carried the same one. */
async function expectPaidOnce(calls: number) {
  expect([api.sizes().reduce((a, b) => a + b, 0), api.charged(), await callsRecorded()]).toEqual([calls, calls, calls]);
}

describe("a backfill cut while its batches are under way", () => {
  it("pays once for each classification, though the filter's discards change which Publications go next", async () => {
    await publish(700, 5);
    await backfillKilledAt("/batches/b1");
    expect(api.sizes()).toEqual([400]);

    // The first run had already settled the hundred its filter dropped.
    expect(await backfill()).toMatchObject({ assessed: 600, deferred: 0 });

    await expectPaidOnce(560);
  }, 60_000);

  it("pays once for each extraction, though newer Publications arrived in between", async () => {
    api.answers((text) => (text.includes("Un robo") ? { reportsIncident: true, incidents: [draft({ crimeType: "robo" })], discardReason: null } : {}));
    await publish(8, 4, 10);
    await backfillKilledAt("/batches/b2");
    await publish(3);

    expect(await backfill()).toMatchObject({ assessed: 9 });

    // Six of the first eight pass the filter, and all of the last three: each is classified and extracted.
    // The judge is asked one thing more, the same for every pair of these Incidents.
    await expectPaidOnce(19);
    expect(await pipeline.extractedIncidents()).toHaveLength(9);
  });

  it("records what a batch cost before waiting for the one that sends its expired requests again", async () => {
    await publish(11);
    api.fails((batch, text) => (batch === "b1" && text.includes("n10.") ? { type: "expired" } : undefined));
    await backfillKilledAt("/batches/b2");
    expect([api.charged(), await callsRecorded()]).toEqual([10, 10]);

    await backfill();

    expect(api.sizes()).toEqual([11, 1]);
    expect([api.charged(), await callsRecorded()]).toEqual([11, 11]);
  });

  it("records an open batch's cost before it trusts its budget, and reads its answers with none left", async () => {
    await publish(4);
    await backfillKilledAt("/batches/b1");
    await publish(1, Infinity, 4);

    // What the four cost, 0.0003 USD, leaves nothing for the fifth.
    expect(await backfill({ budgetUsd: 0.0003 })).toMatchObject({ assessed: 4, deferred: 1 });

    expect(api.sizes()).toEqual([4]);
    expect(await callsRecorded()).toBe(4);
  });

  it("records an open batch's cost first of all, even when a change of model leaves its answers unused", async () => {
    await publish(4);
    await backfillKilledAt("/batches/b1");
    api.requests.length = 0;

    await backfill({ classifier: "claude-sonnet-5-5" });

    expect(api.requests.map(({ method, url }) => `${method} ${url.split("/batches")[1]}`).slice(0, 3)).toEqual(["GET /b1", "GET /b1/results", "POST "]);
    await expectPaidOnce(8);
  });

  it("leaves the lock free when its process dies, and holds it against another process while it runs", async () => {
    await publish(1);
    const running = startProcess();
    let second: unknown;
    api.intercept(async ({ method }) => {
      if (method === "POST") second = await backfill().catch((error: unknown) => error);
      return undefined as never;
    });
    await running.backfill();
    await running.kill();
    expect(second).toBeInstanceOf(UsageError);

    api.intercept(() => undefined);
    await publish(1, Infinity, 1);
    await backfillKilledAt("/batches/b2");
    expect(await backfill()).toMatchObject({ assessed: 1 });
  });
});

describe("a batch the API may have created without telling us", () => {
  const failing = () => backfill().catch((error: unknown) => error);
  const resolve = async (id: string | null) => {
    const run = startProcess();
    await run.resolveBatch(id).finally(run.kill);
  };
  /** The API creates the batch, or not, but answers an error in its place. */
  const failCreation = (status: number, created: boolean) =>
    api.intercept((request) => {
      if (request.method !== "POST") return undefined;
      if (created) api.create(request);
      return { status, body: "" };
    });

  it("stops the backfill, naming the batch that matches, until the operator says it is ours", async () => {
    await publish(3);
    failCreation(500, true);

    const first = await failing();
    api.intercept(() => undefined);
    const again = await failing();

    for (const error of [first, again]) {
      expect(error).toBeInstanceOf(UnconfirmedBatch);
      expect((error as Error).message).toMatch(/3 requests of the classify stage[\s\S]*match: b1\.[\s\S]*backfill batch <its id>[\s\S]*backfill batch none/);
    }
    expect(api.sizes()).toEqual([3]);

    await resolve("b1");
    expect(await backfill()).toMatchObject({ assessed: 3 });
    await expectPaidOnce(3);
  });

  it("sends the requests again once the operator says it was never created", async () => {
    await publish(3);
    api.intercept(({ method }) => {
      if (method === "POST") throw new TypeError("fetch failed");
      return undefined;
    });
    expect(await failing()).toBeInstanceOf(UnconfirmedBatch);
    api.intercept(() => undefined);

    await resolve(null);

    expect(await backfill()).toMatchObject({ assessed: 3 });
    await expectPaidOnce(3);
  });

  it("is left written down by a run that dies while sending it", async () => {
    await publish(3);
    await backfillKilledAt("/batches");

    expect(await failing()).toBeInstanceOf(UnconfirmedBatch);
    expect(api.sizes()).toEqual([]);
  });

  it("refuses an id that is not its own: unknown, already ours or with other requests", async () => {
    await publish(2);
    await backfill();
    await publish(3, Infinity, 2);
    failCreation(503, true);
    await failing();
    api.create({ method: "POST", url: "", headers: {}, body: { requests: [{ custom_id: "other", params: { messages: [] } }] } });
    api.intercept(() => undefined);

    await expect(resolve("b9")).rejects.toThrow(/has no batch b9/);
    await expect(resolve("b1")).rejects.toThrow(/already written down/);
    await expect(resolve("b3")).rejects.toThrow(/does not carry/);
    await resolve("b2");
    await expect(resolve("b2")).rejects.toThrow(/nothing to settle/);
  });

  it.each([400, 401, 413, 429, 529])("is no doubt when the API refuses it with %i: the next run just sends it", async (status) => {
    await publish(2);
    failCreation(status, false);
    expect(await failing()).not.toBeInstanceOf(UnconfirmedBatch);
    api.intercept(() => undefined);

    expect(await backfill()).toMatchObject({ assessed: 2 });
    await expectPaidOnce(2);
  });
});

it("a batch's cost and its billed mark are one: neither stands without the other", async () => {
  const { db, close } = connect(testDatabaseUrl());
  try {
    const journal = drizzleBatchJournal(db, "backfill");
    const intent = await journal.open(["a", "b"], { stage: "classify", model: "m" });
    await journal.confirm(intent, "b1");
    const wrong = { model: "m", inputTokens: 1, outputTokens: 1, costUsd: Number.NaN };
    await expect(journal.settle("b1", [{ ...wrong, inputTokens: 1e12 }], ["a"])).rejects.toThrow();
    expect(await journal.unbilled()).toEqual([{ batchId: "b1", model: "m" }]);

    for (let i = 0; i < 2; i++) await journal.settle("b1", [{ ...wrong, costUsd: 1 }], ["a"]);

    expect(await journal.unbilled()).toEqual([]);
    expect(await journal.find(["a", "b"])).toEqual(new Map([["a", "b1"]]));
    expect((await db.execute(sql`SELECT count(*)::int AS n FROM llm_spend`))[0]).toEqual({ n: 1 });
  } finally {
    await close();
  }
});
