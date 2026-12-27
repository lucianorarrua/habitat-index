import { tmpdir } from "node:os";
import { connect, sql } from "@habitat/db";
import { PgBoss } from "pg-boss";
import { beforeEach, describe, expect, it } from "vitest";
import { backfillLock } from "../src/backfill-lock.ts";
import { expectedErrorMessage, UsageError } from "../src/cli-errors.ts";
import { createPipeline } from "../src/composition.ts";
import { anthropicModels, anthropicSentBatches, checkedBeforePaying, drizzleBatchJournal, keywordFilter, type LlmResponse, type LlmTransport, UnconfirmedBatch } from "../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { testDatabaseUrl } from "./env.ts";
import { fakeBatchApi } from "./fake-batch-api.ts";
import { fakeHttp } from "./fake-http.ts";
import { draft } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { LIVED_IN_EVERYWHERE } from "./scenario.ts";

const history = { since: "2024-12-01T03:00:00.000Z", until: "2026-12-01T03:00:00.000Z" };
const api = fakeBatchApi();

/** The backfill, or a `daily` command, as one process runs it: its own connection, with the batches and the journal the others see. */
function startProcess({ budgetUsd = 10, classifier = "claude-haiku-5-5", direct = false, concurrency = 1, daily = false, transport = api.transport } = {}) {
  const url = testDatabaseUrl();
  const { db } = connect(url);
  const lock = backfillLock(db);
  const journal = drizzleBatchJournal(db, daily ? "monthly" : "backfill");
  // As main.ts does, only the backfill checks its lock.
  const checked = daily ? { transport, journal } : checkedBeforePaying(lock.check, { transport, journal });
  const options = { ...checked, apiKey: () => "test-key", pollIntervalMs: 0 };
  const batched = (model: string) => anthropicModels({ ...options, model, batch: !direct, concurrency });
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
    geocoders: () => [],
    urbanArea: { ...GRAN_SANTA_FE, cities: [] },
    history,
    backfillBudgetUsd: () => budgetUsd,
    lock,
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

describe("a backfill whose lock is lost, its connection dropped", () => {
  /**
   * Drops the connection that holds the backfill's lock, as a restart of Postgres does, once the API is asked for
   * `path`. Only in this database: `pg_locks` lists the whole server's, where other suites may hold theirs.
   */
  const loseLockAt = (path: string, answer?: LlmResponse) => {
    let lost = false;
    api.intercept(async ({ url }) => {
      if (lost || !url.endsWith(path)) return undefined as never;
      lost = true;
      const { db, close } = connect(testDatabaseUrl());
      const dropped = await db.execute(sql`
        SELECT pg_terminate_backend(pid) FROM pg_locks
        WHERE locktype = 'advisory' AND granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`);
      await close();
      expect(dropped).toHaveLength(1);
      return answer as never;
    });
  };

  it("sends no other batch: it stops, saying to run it again, and leaves nothing to settle", async () => {
    await publish(3);
    api.fails((batch, text) => (batch === "b1" && text.includes("n1.") ? { type: "expired" } : undefined));
    loseLockAt("/b1/results");

    const error = await backfill().catch((error: unknown) => error);

    expect(expectedErrorMessage(error)).toMatch(/lost its lock[\s\S]*run it again/);
    expect(api.sizes()).toEqual([3]);
    expect(await backfill()).toMatchObject({ assessed: 3 });
    expect(api.sizes()).toEqual([3, 1]);
    expect([api.charged(), await callsRecorded()]).toEqual([3, 3]);
  });

  it("makes no other direct call either, and records those it made", async () => {
    await publish(3);
    const answer = { reportsIncident: false, discardReason: "not_crime", incidents: [] };
    loseLockAt("/messages");
    const drop = api.transport;
    let calls = 0;
    const run = startProcess({
      direct: true,
      transport: async (request) => {
        if (calls++ === 0) await drop({ ...request, method: "GET" });
        return { status: 200, body: JSON.stringify({ content: [{ type: "text", text: JSON.stringify(answer) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }) };
      },
    });

    const error = await run.backfill().catch((error: unknown) => error);
    await run.kill();

    expect(expectedErrorMessage(error)).toMatch(/lost its lock/);
    expect([calls, await callsRecorded()]).toEqual([1, 1]);
  });

  it("ends well when it had nothing left to send, so it still exports and prints its summary", async () => {
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadCensus(GRAN_SANTA_FE.slug, LIVED_IN_EVERYWHERE);
    await publish(3);
    loseLockAt("/b1/results");
    const run = startProcess();
    try {
      expect(await run.backfill()).toMatchObject({ assessed: 3, deferred: 0 });
      expect(await run.exportIncidentsAndLayer(GRAN_SANTA_FE.slug)).toMatchObject({ incidents: [] });
      expect(await run.backfillSummary()).toMatchObject({ total: { publications: 3, waiting: 0, discarded: 3 } });
    } finally {
      await run.kill();
    }
  });

  it("fails with its work's own error, not with the lost lock's", async () => {
    await publish(1);
    loseLockAt("/b1/results", { status: 401, body: "" });

    await expect(backfill()).rejects.toThrow(/results answered 401/);
  });
});

describe("direct calls, each paid for as soon as it answers", () => {
  /** 0.002 USD a call with Haiku, and 0.04 with Sonnet: more than what its bound leaves out of a small budget. */
  const usage = { input_tokens: 10_000, output_tokens: 2000 };
  const answer = JSON.stringify({ reportsIncident: true, discardReason: null, incidents: [draft({ crimeType: "robo" })], verdict: "different" });

  /** A Messages API that answers every call, except as `instead` says of the nth, and counts those it charged. */
  const messagesApi = (instead: (call: number) => LlmResponse | "hang" | undefined = () => undefined) => {
    const calls = { made: 0, charged: 0 };
    const transport: LlmTransport = async () => {
      const other = instead(++calls.made);
      if (other === "hang") return new Promise<never>(() => {});
      if (!other || other.status === 200) calls.charged++;
      return other ?? message(answer);
    };
    return { calls, transport };
  };
  const message = (text: string, stop_reason = "end_turn"): LlmResponse => ({
    status: 200,
    body: JSON.stringify({ content: [{ type: "text", text }], stop_reason, usage }),
  });

  /** Runs until the calls from the nth on get no answer, and every answered one is recorded; then the process dies. */
  async function cutAt(nth: number, work: (run: ReturnType<typeof startProcess>) => Promise<unknown>, daily = false) {
    const { calls, transport } = messagesApi((call) => (call >= nth ? "hang" : undefined));
    const run = startProcess({ direct: true, concurrency: 4, daily, transport });
    void work(run).catch(() => {});
    try {
      await expect.poll(() => calls.made).toBe(nth + 3);
      await expect.poll(async () => (await pipeline.spendByStage()).reduce((total, { calls }) => total + calls, 0)).toBe(nth - 1);
    } finally {
      await run.kill();
    }
    expect(calls.charged).toBe(nth - 1);
  }

  it("are recorded when a run dies in the middle of the classification, so the next one's budget counts them", async () => {
    await publish(12);
    await cutAt(8, (run) => run.backfill());

    // Seven calls at 0.002 USD leave nothing of what may go to assessing, though one call would fit in it.
    const { calls, transport } = messagesApi();
    expect(await backfill({ direct: true, transport, budgetUsd: 0.015 })).toMatchObject({ assessed: 0, deferred: 12 });
    expect(calls.made).toBe(0);
    expect(await backfill({ direct: true, transport, budgetUsd: 0.05, classifier: "claude-haiku-5-5" })).toMatchObject({ deferred: 12 });
    expect(calls.made).toBeGreaterThan(0);
  });

  it("are recorded when a run dies in the middle of the extraction, and once each when the next one ends", async () => {
    await publish(8);
    await cutAt(12, (run) => run.backfill());
    expect(await pipeline.spendByStage()).toMatchObject([
      { stage: "classify", calls: 8 },
      { stage: "extract", calls: 3 },
    ]);

    const { calls, transport } = messagesApi();
    expect(await backfill({ direct: true, concurrency: 4, transport })).toMatchObject({ assessed: 8 });

    expect(await callsRecorded()).toBe(11 + calls.charged);
  });

  it("are recorded on the month's budget when a daily command dies", async () => {
    await publish(12);
    const urls = (await pipeline.publications()).map(({ url }) => url);
    await cutAt(8, (run) => run.assessPublications(urls), true);

    expect(await pipeline.spendByStage()).toMatchObject([{ budget: "monthly", stage: "classify", calls: 7 }]);
  });

  it("are recorded once each when one fails and others give no usable answer", async () => {
    await publish(8);
    const { calls, transport } = messagesApi((call) => {
      if (call === 3) return { status: 401, body: "" };
      if (call === 4) return message(answer, "max_tokens");
      if (call === 5) return message("", "refusal");
      return call === 6 ? message("not JSON") : undefined;
    });

    await expect(backfill({ direct: true, concurrency: 4, transport })).rejects.toThrow(/answered 401/);

    expect(calls).toEqual({ made: 8, charged: 7 });
    expect(await callsRecorded()).toBe(7);
  });

  it("stop when what one cost cannot be recorded", async () => {
    await publish(12);
    const { calls, transport } = messagesApi();
    const { db, close } = connect(testDatabaseUrl());
    await db.execute(sql`ALTER TABLE llm_spend ADD CONSTRAINT refuses_all CHECK (false)`);
    try {
      await expect(backfill({ direct: true, concurrency: 4, transport })).rejects.toThrow(/0\.002 USD[\s\S]*could not be recorded/);
    } finally {
      await db.execute(sql`ALTER TABLE llm_spend DROP CONSTRAINT refuses_all`);
      await close();
    }
    expect(calls.made).toBe(4);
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

  it("is not taken for never created while the API holds a batch that is, or may be, it", async () => {
    await publish(3);
    failCreation(500, true);
    await failing();
    // Another of the same size, with other requests: it is no reason to refuse once it can be read.
    const other = { requests: ["x", "y", "z"].map((custom_id) => ({ custom_id, params: { messages: [] } })) };
    api.create({ method: "POST", url: "", headers: {}, body: other });
    api.intercept(() => undefined);

    const refusal = await resolve(null).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(UsageError);
    expect((refusal as Error).message).toMatch(/b1[\s\S]*backfill batch b1/);
    expect((refusal as Error).message).not.toContain("b2");
    await resolve("b1");
    expect(await backfill()).toMatchObject({ assessed: 3 });
    expect([api.charged(), await callsRecorded()]).toEqual([3, 3]);
  });

  it("can be told never created though an unrelated batch of its size exists, once that one has ended", async () => {
    await publish(1);
    failCreation(500, false);
    await failing();
    api.create({ method: "POST", url: "", headers: {}, body: { requests: [{ custom_id: "other", params: { messages: [] } }] } });
    api.intercept(({ url }) => {
      if (!url.includes("?")) return undefined;
      const data = [{ id: "b1", processing_status: "in_progress", created_at: new Date().toISOString(), request_counts: { processing: 1 } }];
      return { status: 200, body: JSON.stringify({ data }) };
    });
    await expect(resolve(null)).rejects.toThrow(/b1[\s\S]*still/);
    api.intercept(() => undefined);

    await resolve(null);

    expect(await backfill()).toMatchObject({ assessed: 1 });
  });

  it("is not taken for never created when the API cannot be asked", async () => {
    await publish(1);
    failCreation(500, true);
    await failing();
    api.intercept(() => ({ status: 500, body: "" }));
    await expect(resolve(null)).rejects.toThrow(UsageError);
    api.intercept(() => undefined);

    await resolve("b1");
  });

  it("can be told never created when the API no longer keeps the results of the one that matches", async () => {
    await publish(1);
    failCreation(500, true);
    await failing();
    api.intercept(({ url }) => (url.endsWith("/results") ? { status: 404, body: "" } : undefined));

    await expect(resolve("b1")).rejects.toThrow(/no longer keeps/);
    await resolve(null);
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

it("a batch whose record is gone is an error that names it: its cost could not be recorded", async () => {
  const { db, close } = connect(testDatabaseUrl());
  try {
    const journal = drizzleBatchJournal(db, "backfill");
    const intent = await journal.open(["a"], { stage: "classify", model: "m" });
    await journal.cancel(intent);

    await expect(journal.confirm(intent, "b1")).rejects.toThrow(/b1/);
    await expect(journal.settle("b1", [{ model: "m", inputTokens: 1, outputTokens: 1, costUsd: 1 }], ["a"])).rejects.toThrow(/b1/);

    const other = await journal.open(["a"], { stage: "classify", model: "m" });
    await journal.confirm(other, "b2");
    await expect(journal.confirm(other, "b3")).rejects.toThrow(/b3/);
    // Nor is it cancelled as never created, by whoever saw it unconfirmed, or cancelled twice.
    await expect(journal.cancel(other)).rejects.toThrow(/unconfirmed/);
    await expect(journal.cancel(intent)).rejects.toThrow(/unconfirmed/);
    expect(await journal.unbilled()).toEqual([{ batchId: "b2", model: "m" }]);
  } finally {
    await close();
  }
});
