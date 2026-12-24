import { beforeEach, describe, expect, it } from "vitest";
import { UsageError } from "../src/cli-errors.ts";
import { backfillBudgetFrom } from "../src/settings.ts";
import type { Source } from "../src/sources/index.ts";
import { fakeGeocoder, PLACES } from "./fake-geocoder.ts";
import { fakeHttp, page, rss } from "./fake-http.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";

const FEED = "https://www.airedesantafe.com.ar/rss/pages/policiales.xml";
const AIRE: Source = { slug: "aire", name: "Aire de Santa Fe", type: "portal", feeds: [{ kind: "rss", url: FEED, schedule: "0 * * * *" }] };
const UNO: Source = { slug: "uno", name: "Uno Santa Fe", type: "newspaper", feeds: [] };

const http = fakeHttp();
const llm = fakeLlm();
const georef = fakeGeocoder();
/** The 24 months of the backfill, in Santa Fe's time. */
const history = { since: "2024-12-01T03:00:00.000Z", until: "2026-12-01T03:00:00.000Z" };
const pipeline = usePipeline({
  http: http.client,
  llm: llm.stages,
  geocoders: [georef.geocoder],
  history,
  backfillBudgetUsd: 50,
  now: () => new Date("2026-12-23T12:00:00Z"),
});

beforeEach(async () => {
  http.reset();
  llm.reset();
  georef.reset();
  georef.knows("Bv. Gálvez y Rivadavia", [...PLACES.downtownSantaFe], "intersection");
  await pipeline.loadSources([AIRE, UNO]);
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
});

async function publish(slug: string, body: string, publishedAt: string, sourceSlug = "aire") {
  const url = `https://example.com/${sourceSlug}/${slug}`;
  await pipeline.storePublication({ url, sourceSlug, title: slug, publishedAt, content: `<article><p>${body}</p></article>` });
  return url;
}

const costOf = async (budget: string) =>
  (await pipeline.spendByStage()).filter((s) => s.budget === budget).reduce((total, { costUsd }) => total + costUsd, 0);

describe("the historical backfill", () => {
  it("assesses, places and deduplicates the Publications of its 24 months, leaving the current ones to the jobs", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    const old = await publish("viejo", "Un arrebato.", "2025-03-10T15:00:00.000Z");
    const followUp = await publish("viejo", "El arrebato del centro.", "2025-03-10T18:00:00.000Z", "uno");
    await publish("anterior", "Un arrebato de 2023, editado hace poco.", "2023-05-01T15:00:00.000Z");
    const current = await publish("actual", "Un arrebato.", "2026-12-20T15:00:00.000Z");

    const { assessed, deferred } = await pipeline.backfill();

    expect({ assessed, deferred }).toEqual({ assessed: 2, deferred: 0 });
    expect(await pipeline.extractedIncidents()).toMatchObject([
      { occurredOn: "2025-03-10", status: "confirmed", urbanArea: "gran-santa-fe", publicationUrls: [old, followUp] },
    ]);
    expect((await pipeline.assessPending()).assessed.map((a) => a.url)).toEqual([current]);
  });

  it("a historical Publication a scan stores waits for the backfill, while a current one gets its job", async () => {
    const old = { url: "https://www.airedesantafe.com.ar/policiales/viejo-n1", title: "Viejo", publishedAt: "2025-03-10T15:00:00.000Z" };
    const current = { url: "https://www.airedesantafe.com.ar/policiales/actual-n2", title: "Actual", publishedAt: "2026-12-20T15:00:00.000Z" };
    http.serve(FEED, rss([old, current]));
    for (const { url, title } of [old, current]) http.serve(url, page(title));

    await pipeline.scanFeed(FEED);
    await pipeline.drainJobs();

    expect(await pipeline.publications()).toHaveLength(2);
    expect(llm.seen.classify).toEqual([current.url]);
  });

  it("spends from its own budget, not from the month's", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    llm.costEachCall(20);
    await publish("viejo", "Un arrebato.", "2025-03-10T15:00:00.000Z");
    const current = await publish("actual", "Un arrebato.", "2026-12-20T15:00:00.000Z");

    await pipeline.backfill();
    expect([await costOf("backfill"), await costOf("monthly")]).toEqual([40, 0]);

    // The month's 20 USD are untouched, so the current one is still classified.
    await pipeline.assessPending();
    expect(llm.seen.classify).toContain(current);
    expect([await costOf("backfill"), await costOf("monthly")]).toEqual([40, 20]);
  });

  it("never goes past its budget (50 USD here): it makes only the calls that fit, newest Publications first, and leaves the rest", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    llm.costEachCall(9);
    const oldest = await publish("a", "Un arrebato.", "2025-01-10T15:00:00.000Z");
    const middle = await publish("b", "Un arrebato.", "2025-06-10T15:00:00.000Z");
    const newest = await publish("c", "Un arrebato.", "2026-01-10T15:00:00.000Z");

    // Classifying the three costs 27; two extractions (45) fit and the third (54) does not.
    expect(await pipeline.backfill()).toMatchObject({ assessed: 2, deferred: 1 });
    expect(llm.seen.classify).toEqual([newest, middle, oldest]);
    expect(llm.seen.extract).toEqual([newest, middle]);

    // Running it again pays for nothing more, and the month's budget never picks up what was left.
    expect(await pipeline.backfill()).toMatchObject({ assessed: 0, deferred: 1 });
    expect((await pipeline.assessPending()).assessed).toEqual([]);
    expect(await costOf("backfill")).toBe(45);
  });

  it("keeps part of its budget for the duplicate judge, whose doubts would leave Incidents off the map", async () => {
    georef.knows("Rivadavia al 2500", [PLACES.downtownSantaFe[0] + 0.005, PLACES.downtownSantaFe[1]]);
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    llm.script("asalto", { incidents: [{ crimeType: "robo", locationText: "Rivadavia al 2500" }] });
    llm.judgeSays("different");
    // 39 USD already spent on Publications that report no crime.
    llm.costEachCall(9.75);
    for (let i = 0; i < 4; i++) await publish(`muestra-${i}`, "Una muestra.", "2025-06-10T15:00:00.000Z");
    await pipeline.backfill();
    llm.costEachCall(1.5);
    await publish("x", "Un arrebato.", "2026-01-10T15:00:00.000Z");
    await publish("y", "Un asalto.", "2026-01-10T16:00:00.000Z");
    await publish("z", "Un arrebato.", "2025-01-10T16:00:00.000Z");

    // Three classified and two extracted make 46.5; the third extraction would eat into the last 3 USD.
    expect(await pipeline.backfill()).toMatchObject({ assessed: 2, deferred: 1, deduplication: { compared: 2 } });

    expect(llm.seen.judge).toHaveLength(1);
    expect((await pipeline.extractedIncidents()).map((i) => i.status)).toEqual(["confirmed", "confirmed"]);
    expect(await costOf("backfill")).toBe(48);
  });

  it("sends no model, and counts apart, the Publications of a historical feed that nothing dates", async () => {
    const SITEMAP = "https://www.unosantafe.com.ar/sitemap/news-full/sitemap-index.xml";
    const sitemap: Source["feeds"][number] = { kind: "sitemap", url: SITEMAP, schedule: "15 5 * * *", since: history.since, historical: true };
    await pipeline.loadSources([AIRE, { ...UNO, feeds: [sitemap] }]);
    const old = "https://www.unosantafe.com.ar/policiales/sin-fecha-n1";
    const daily = "https://www.airedesantafe.com.ar/policiales/sin-fecha-n2";
    http.serve(SITEMAP, `<urlset><url><loc>${old}</loc><lastmod>2025-05-01T10:00:00Z</lastmod></url></urlset>`);
    http.serve(FEED, `<rss version="2.0"><channel><item><title>Actual</title><link>${daily}</link></item></channel></rss>`);
    for (const url of [old, daily]) http.serve(url, page("Un arrebato."));

    for (const feed of [SITEMAP, FEED]) await pipeline.scanFeed(feed);
    await pipeline.drainJobs();
    await pipeline.assessPending();
    await pipeline.backfill();

    expect(await pipeline.publications()).toHaveLength(2);
    expect(llm.seen.filter).toEqual([daily]);
    expect(await pipeline.backfillSummary()).toMatchObject({
      sources: [{ source: "uno", publications: 0, waiting: 0, undated: 1 }],
      total: { publications: 0, waiting: 0, undated: 1 },
    });
  });

  describe("a Publication seen by both a historical feed and a daily one", () => {
    const url = "https://www.airedesantafe.com.ar/policiales/nota-n1";
    const content = "<article><p>Un arrebato.</p></article>";
    const seenBy = (feed: "historical" | "daily", publishedAt?: string) =>
      pipeline.storePublication({ url, sourceSlug: "aire", content, historical: feed === "historical", publishedAt });
    const swept = async () => (await pipeline.assessPending()).assessed.map((a) => a.url);
    const DATE = "2026-12-20T15:00:00.000Z";
    const EARLIER = "2025-03-10T15:00:00.000Z";
    const datesStored = async () => (await pipeline.publications()).map((p) => p.publishedAt);

    it("is dated by the daily one when the historical could not, without a download, and the sweep assesses it", async () => {
      await seenBy("historical");
      expect(await swept()).toEqual([]);

      expect(await pipeline.storePublication({ url, sourceSlug: "aire", publishedAt: DATE })).toEqual({ stored: false, url });

      expect(http.requests).toEqual([]);
      expect(await datesStored()).toEqual([DATE]);
      expect((await pipeline.backfillSummary()).total.undated).toBe(0);
      expect(await swept()).toEqual([url]);
    });

    it("counts as current once a daily feed lists it, though that one has no date either", async () => {
      await seenBy("historical");
      await seenBy("daily");

      expect(await datesStored()).toEqual([null]);
      expect(await swept()).toEqual([url]);
    });

    it("stays current when the historical one comes second, and undated too", async () => {
      await seenBy("daily");
      await seenBy("historical");

      expect(await swept()).toEqual([url]);
    });

    it("keeps its first date, whichever feed gave it", async () => {
      await seenBy("daily", DATE);
      await seenBy("historical", EARLIER);
      expect(await datesStored()).toEqual([DATE]);
    });

    it("goes to the backfill when a historical sighting dates it in the history", async () => {
      await seenBy("historical");
      await seenBy("historical", EARLIER);

      expect(await datesStored()).toEqual([EARLIER]);
      expect(await swept()).toEqual([]);
      expect(await pipeline.backfill()).toMatchObject({ assessed: 1 });
    });

    it("is found by its key when each feed lists it under another URL", async () => {
      const canonical = `<link rel="canonical" href="${url}">${content}`;
      const under = (path: string, rest: object) => pipeline.storePublication({ url: `${url}/${path}`, sourceSlug: "aire", content: canonical, ...rest });
      await under("a", { historical: true });
      await under("b", { publishedAt: DATE });

      expect(await datesStored()).toEqual([DATE]);
      expect(await swept()).toEqual([url]);
    });

    it("ends the same when they see it at once", async () => {
      for (let i = 0; i < 15; i++) {
        const lead = { url: `${url}${i}`, sourceSlug: "aire", content };
        await Promise.all([
          pipeline.storePublication({ ...lead, historical: true }),
          pipeline.storePublication({ ...lead, publishedAt: DATE }),
          pipeline.storePublication({ ...lead, historical: true }),
          pipeline.storePublication(lead),
        ]);
      }

      expect(new Set(await datesStored())).toEqual(new Set([DATE]));
      expect(await swept()).toHaveLength(15);
    });
  });

  it("runs once at a time: a second one is refused, while the summary still works", async () => {
    await publish("viejo", "Una muestra.", "2025-03-10T15:00:00.000Z");
    let second: unknown;
    let summary: unknown;

    await pipeline.backfill(async () => {
      second = pipeline.backfill().catch((error: unknown) => error);
      summary = pipeline.backfillSummary();
    });

    expect(await second).toBeInstanceOf(UsageError);
    expect(await summary).toMatchObject({ total: { publications: 1 } });
    // The lock went with the first one.
    expect(await pipeline.backfill()).toMatchObject({ assessed: 0 });
  });

  it("summarizes each Source's Publications and confirmed, pending and dismissed Incidents", async () => {
    georef.knows("Mitre 100", [...PLACES.recreo]);
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    llm.script("cables", { incidents: [{ crimeType: "otro" }] });
    llm.script("recreo", { incidents: [{ crimeType: "hurto", locationText: "Mitre 100" }] });
    llm.script("ilegible", { incidents: [{}], extractionFails: "refusal" });
    await publish("a", "Un arrebato.", "2025-03-10T15:00:00.000Z");
    await publish("a", "Un arrebato.", "2025-03-10T18:00:00.000Z", "uno");
    await publish("b", "Acopio de cables.", "2025-04-10T15:00:00.000Z");
    await publish("c", "Hurto en Recreo.", "2025-05-10T15:00:00.000Z");
    await publish("d", "Una muestra.", "2025-06-10T15:00:00.000Z");
    await publish("e", "Texto ilegible.", "2025-07-10T15:00:00.000Z");
    await publish("actual", "Un arrebato.", "2026-12-20T15:00:00.000Z");
    await pipeline.backfill();
    await publish("f", "Llegó después.", "2025-08-10T15:00:00.000Z", "uno");

    expect(await pipeline.backfillSummary()).toEqual({
      sources: [
        { source: "aire", publications: 5, waiting: 0, discarded: 1, failed: 1, undated: 0, confirmed: 1, pending: 1, dismissed: 1 },
        { source: "uno", publications: 2, waiting: 1, discarded: 0, failed: 0, undated: 0, confirmed: 1, pending: 0, dismissed: 0 },
      ],
      // The Incident both Sources report counts once.
      total: { source: "total", publications: 7, waiting: 1, discarded: 1, failed: 1, undated: 0, confirmed: 1, pending: 1, dismissed: 1 },
      spentUsd: expect.closeTo(0.011, 6),
    });
  });
});

describe("the backfill's budget setting", () => {
  it("is 10 USD unless set, and never more than 50", () => {
    expect(backfillBudgetFrom(undefined)).toBe(10);
    expect(backfillBudgetFrom("")).toBe(10);
    expect(backfillBudgetFrom("15")).toBe(15);
    for (const wrong of ["51", "0", "-5", "diez", " ", "Infinity", "10,5"]) {
      expect(() => backfillBudgetFrom(wrong)).toThrow(UsageError);
      expect(() => backfillBudgetFrom(wrong)).toThrow(/BACKFILL_BUDGET_USD/);
    }
  });
});
