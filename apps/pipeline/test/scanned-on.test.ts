import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { incidentExportSchema } from "@habitat/shared";
import { beforeEach, describe, expect, it } from "vitest";
import type { Source } from "../src/sources/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { fakeHttp, page, rss } from "./fake-http.ts";
import { usePipeline } from "./harness.ts";
import { LIVED_IN_EVERYWHERE } from "./scenario.ts";

const FIRST = "https://www.airedesantafe.com.ar/rss/pages/policiales.xml";
const SECOND = "https://www.airedesantafe.com.ar/rss/pages/santa-fe.xml";
const SITEMAP = "https://www.airedesantafe.com.ar/sitemap/news-full/sitemap-index.xml";
const MONTH = "https://www.airedesantafe.com.ar/sitemap/news-full/2026-12.xml";
const sourceWith = (...urls: string[]): Source => ({
  slug: "aire",
  name: "Aire de Santa Fe",
  type: "portal",
  feeds: urls.map((url) => ({ kind: "rss", url, schedule: "0 * * * *" })),
});

let target: string;
let now: Date;
const http = fakeHttp();
const pipeline = usePipeline({ exportDirectory: () => target, http: http.client, now: () => now });

beforeEach(async () => {
  target = await mkdtemp(join(tmpdir(), "habitat-export-"));
  http.reset();
  http.serve(FIRST, rss([]));
  http.serve(SECOND, rss([]));
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  await pipeline.loadCensus(GRAN_SANTA_FE.slug, LIVED_IN_EVERYWHERE);
  await pipeline.loadSources([sourceWith(FIRST, SECOND)]);
});

async function scanAt(instant: string, url: string) {
  now = new Date(instant);
  await pipeline.scanFeed(url);
}

/** The day the exported file says its Incidents were searched for, in an export made at that instant. */
async function scannedOnAt(instant: string) {
  now = new Date(instant);
  await pipeline.exportIncidentsAndLayer(GRAN_SANTA_FE.slug);
  return incidentExportSchema.parse(JSON.parse(await readFile(join(target, GRAN_SANTA_FE.slug, "incidents.json"), "utf8"))).scannedOn;
}

describe("the day the Incidents were searched for", () => {
  it("is that of the feed scanned longest ago, even when a scan finds nothing new, and exporting again does not move it", async () => {
    await scanAt("2026-12-28T15:00:00.000Z", FIRST);
    await scanAt("2026-12-30T15:00:00.000Z", SECOND);

    expect(await scannedOnAt("2026-12-30T16:00:00.000Z")).toBe("2026-12-28");
    expect(await scannedOnAt("2027-01-05T16:00:00.000Z")).toBe("2026-12-28");

    await scanAt("2026-12-31T15:00:00.000Z", FIRST);
    expect(await scannedOnAt("2026-12-31T16:00:00.000Z")).toBe("2026-12-30");
  });

  it("is Santa Fe's day, not UTC's", async () => {
    await scanAt("2026-12-31T02:59:00.000Z", FIRST);
    await scanAt("2026-12-31T15:00:00.000Z", SECOND);

    expect(await scannedOnAt("2026-12-31T16:00:00.000Z")).toBe("2026-12-30");
  });

  it("does not move with a scan that fails", async () => {
    await scanAt("2026-12-28T15:00:00.000Z", FIRST);
    await scanAt("2026-12-28T15:00:00.000Z", SECOND);
    http.serve(FIRST, "", 503);

    await expect(scanAt("2026-12-30T15:00:00.000Z", FIRST)).rejects.toThrow();
    await scanAt("2026-12-30T15:00:00.000Z", SECOND);

    expect(await scannedOnAt("2026-12-30T16:00:00.000Z")).toBe("2026-12-28");
  });

  it.each([
    ["an RSS feed", FIRST, FIRST],
    ["a sitemap", SITEMAP, SITEMAP],
    ["a sitemap that an index lists", SITEMAP, MONTH],
  ])("does not move when the site answers with a page instead of %s", async (_, feed, broken) => {
    await pipeline.loadSources([{ ...sourceWith(FIRST), feeds: [...sourceWith(FIRST).feeds, { kind: "sitemap", url: SITEMAP, schedule: "0 5 * * *", since: "2026-12-01T03:00:00.000Z" }] }]);
    http.serve(SITEMAP, `<sitemapindex><sitemap><loc>${MONTH}</loc><lastmod>2026-12-28</lastmod></sitemap></sitemapindex>`);
    http.serve(MONTH, "<urlset></urlset>");
    await scanAt("2026-12-28T15:00:00.000Z", FIRST);
    await scanAt("2026-12-28T15:00:00.000Z", SITEMAP);
    http.serve(broken, page("Volvemos en un rato"));

    await expect(scanAt("2026-12-30T15:00:00.000Z", feed)).rejects.toThrow(`${broken} did not answer with`);

    await scanAt("2026-12-30T15:00:00.000Z", feed === FIRST ? SITEMAP : FIRST);
    expect(await scannedOnAt("2026-12-30T16:00:00.000Z")).toBe("2026-12-28");
  });

  it("is not known while a configured feed was never scanned", async () => {
    await scanAt("2026-12-28T15:00:00.000Z", FIRST);
    expect(await scannedOnAt("2026-12-28T16:00:00.000Z")).toBeNull();

    // A feed no longer configured does not hold it back, and loading the configuration again keeps the date.
    await pipeline.loadSources([sourceWith(FIRST)]);
    expect(await scannedOnAt("2026-12-29T16:00:00.000Z")).toBe("2026-12-28");
  });

  it("is not known with no feed configured", async () => {
    await pipeline.loadSources([]);

    expect(await scannedOnAt("2026-12-28T16:00:00.000Z")).toBeNull();
  });
});
