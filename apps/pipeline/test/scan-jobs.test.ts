import { beforeEach, describe, expect, it } from "vitest";
import { GRAN_SANTA_FE_SOURCES, type Source } from "../src/sources/index.ts";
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
