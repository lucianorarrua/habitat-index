import { beforeEach, describe, expect, it } from "vitest";
import { scanReportText } from "../src/scan-report-text.ts";
import { type Feed, GRAN_SANTA_FE_SOURCES, type Source } from "../src/sources/index.ts";
import { recorded } from "./contracts/fixtures.ts";
import { fakeHttp, page, rss } from "./fake-http.ts";
import { usePipeline } from "./harness.ts";

const http = fakeHttp();
const pipeline = usePipeline({ http: http.client });

const LT10_RSS = "https://www.lt10.com.ar/lt10.rss";
const LT10_WALK = "https://www.lt10.com.ar/noticia/{id}--x";
const LT10: Source = {
  slug: "lt10",
  name: "LT10",
  type: "radio",
  feeds: [
    { kind: "rss", url: LT10_RSS, schedule: "*/30 * * * *" },
    {
      kind: "lt10-id-walk",
      url: LT10_WALK,
      schedule: "*/10 * * * *",
      startId: 451000,
      batchSize: 300,
      maxMisses: 50,
      sections: ["policiales"],
    },
  ],
};

beforeEach(async () => {
  http.reset();
  await pipeline.unscheduleScans();
});

describe("periodic scans", () => {
  it("schedules a scan of every configured feed on its cron", async () => {
    await pipeline.loadSources([LT10]);

    await pipeline.scheduleScans();

    expect(await pipeline.scheduledScans()).toEqual([
      { feedUrl: LT10_RSS, cron: "*/30 * * * *" },
      { feedUrl: LT10_WALK, cron: "*/10 * * * *" },
    ]);
  });

  it("stops scanning the feeds dropped from the configuration", async () => {
    await pipeline.loadSources([LT10]);
    await pipeline.scheduleScans();

    await pipeline.loadSources([{ ...LT10, feeds: [LT10.feeds[0]!] }]);
    await pipeline.scheduleScans();

    expect(await pipeline.scheduledScans()).toEqual([{ feedUrl: LT10_RSS, cron: "*/30 * * * *" }]);
  });

  it("the configured Gran Santa Fe Sources load and each of their feeds gets its periodic scan", async () => {
    await pipeline.loadSources(GRAN_SANTA_FE_SOURCES);

    await pipeline.scheduleScans();

    const feeds = GRAN_SANTA_FE_SOURCES.flatMap((source) => source.feeds);
    expect(await pipeline.scheduledScans()).toHaveLength(feeds.length);
    expect(GRAN_SANTA_FE_SOURCES.map((source) => source.slug)).toEqual(["aire", "el-litoral", "lt10", "uno", "el-santotomesino", "humanews"]);
  });

  it("a scan job, as the cron sends it, scans the feed and stores its new Publications", async () => {
    const url = "https://www.lt10.com.ar/noticia/515320--atacaron-a-tiros";
    http.serve(LT10_RSS, rss([{ url, title: "Atacaron a tiros", publishedAt: "2026-12-01T23:39:00.000Z" }]));
    http.serve(url, page("Atacaron a tiros"));
    await pipeline.loadSources([LT10]);

    await pipeline.requestScan(LT10_RSS);
    await pipeline.drainJobs();

    expect((await pipeline.publications()).map((p) => p.url)).toEqual([url]);
  });

  it("scanning now tells which feeds reached the end, which stopped at their limit and which failed", async () => {
    const down = "https://www.lt10.com.ar/otro.rss";
    http.serve(LT10_RSS, rss([]));
    http.serve(down, page("Volvemos en un rato"));
    http.serve("https://www.lt10.com.ar/noticia/451000--x", recorded("lt10-note-515320.html"));
    const walk = { ...LT10.feeds[1]!, batchSize: 1 } as Feed;
    await pipeline.loadSources([{ ...LT10, feeds: [LT10.feeds[0]!, walk, { kind: "rss", url: down, schedule: "0 * * * *" }] }]);
    // One of them was already waiting: it is that scan that counts.
    await pipeline.requestScan(LT10_WALK);

    const { feeds } = await pipeline.scanNow();

    expect(feeds).toEqual([
      { feedUrl: LT10_RSS, outcome: "reached_end" },
      { feedUrl: LT10_WALK, outcome: "stopped_short" },
      { feedUrl: down, outcome: "failed", error: `${down} did not answer with an RSS feed.` },
    ]);
    expect(await pipeline.scanNow([LT10_RSS])).toMatchObject({ feeds: [{ feedUrl: LT10_RSS, outcome: "reached_end" }] });
  });

  it("prints a line per feed and the command that repeats the ones left short", () => {
    const text = scanReportText([
      { feedUrl: LT10_RSS, outcome: "reached_end" },
      { feedUrl: LT10_WALK, outcome: "stopped_short" },
      { feedUrl: "https://a.example/rss", outcome: "failed", error: "it is down" },
    ]);

    expect(text.split("\n")).toEqual([
      `reached_end    ${LT10_RSS}`,
      `stopped_short  ${LT10_WALK}`,
      "failed         https://a.example/rss (it is down)",
      "These did not reach the end, so their date did not move. Scan them again, one by one, until they say reached_end:",
      `  scan '${LT10_WALK}'`,
      "  scan 'https://a.example/rss'",
    ]);
    expect(scanReportText([{ feedUrl: LT10_RSS, outcome: "reached_end" }])).toBe(`reached_end    ${LT10_RSS}`);
  });

  it("a feed with a scan already waiting does not get a second one, so two scans never read the same mark", async () => {
    const url = "https://www.lt10.com.ar/noticia/515320--atacaron-a-tiros";
    http.serve(LT10_RSS, rss([{ url, title: "Atacaron a tiros", publishedAt: "2026-12-01T23:39:00.000Z" }]));
    http.serve(url, page("Atacaron a tiros"));
    const otherRss = "https://www.lt10.com.ar/otro.rss";
    http.serve(otherRss, rss([]));
    await pipeline.loadSources([{ ...LT10, feeds: [LT10.feeds[0]!, { kind: "rss", url: otherRss, schedule: "0 * * * *" }] }]);

    const first = await pipeline.requestScan(LT10_RSS);
    const second = await pipeline.requestScan(LT10_RSS);
    const otherFeed = await pipeline.requestScan(otherRss);

    expect(first).not.toBeNull();
    expect(second).toBeNull();
    expect(otherFeed).not.toBeNull();
    await pipeline.drainJobs();
    expect(http.requests.filter((request) => request === LT10_RSS)).toHaveLength(1);
  });
});
