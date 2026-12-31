import { beforeEach, describe, expect, it } from "vitest";
import type { Source } from "../src/sources/index.ts";
import { fakeHttp, page, rss } from "./fake-http.ts";
import { recorded } from "./contracts/fixtures.ts";
import { usePipeline } from "./harness.ts";

const http = fakeHttp();
const pipeline = usePipeline({ http: http.client });

const FEED = "https://www.airedesantafe.com.ar/rss/pages/policiales.xml";
const AIRE: Source = {
  slug: "aire",
  name: "Aire de Santa Fe",
  type: "portal",
  feeds: [{ kind: "rss", url: FEED, schedule: "0 * * * *" }],
};

const robbery = {
  url: "https://www.airedesantafe.com.ar/policiales/robo-en-candioti-n1",
  title: "Robo en Candioti",
  publishedAt: "2026-12-01T10:00:00.000Z",
};
const shooting = {
  url: "https://www.airedesantafe.com.ar/policiales/balacera-en-barranquitas-n2",
  title: "Balacera en Barranquitas",
  publishedAt: "2026-12-02T10:00:00.000Z",
};

beforeEach(() => http.reset());

async function scan(feedUrl: string) {
  await pipeline.scanFeed(feedUrl);
  await pipeline.drainJobs();
}

describe("ingest a Source's feeds", () => {
  it("a Source with an RSS feed only needs configuring: scanning stores each Publication raw", async () => {
    http.serve(FEED, rss([robbery, shooting]));
    http.serve(robbery.url, page("Robo en Candioti"));
    http.serve(shooting.url, page("Balacera en Barranquitas"));
    await pipeline.loadSources([AIRE]);

    await scan(FEED);

    expect(await pipeline.publications()).toEqual([
      {
        url: robbery.url,
        sourceSlug: "aire",
        title: "Robo en Candioti",
        publishedAt: robbery.publishedAt,
        content: page("Robo en Candioti"),
        fetchedAt: expect.any(String),
      },
      {
        url: shooting.url,
        sourceSlug: "aire",
        title: "Balacera en Barranquitas",
        publishedAt: shooting.publishedAt,
        content: page("Balacera en Barranquitas"),
        fetchedAt: expect.any(String),
      },
    ]);
  });

  it("scanning the same feed again stores no duplicates, fetches only what is new and advances the mark", async () => {
    const arrest = {
      url: "https://www.airedesantafe.com.ar/policiales/detenido-en-santo-tome-n3",
      title: "Detenido en Santo Tomé",
      publishedAt: "2026-12-03T10:00:00.000Z",
    };
    http.serve(robbery.url, page("Robo en Candioti"));
    http.serve(shooting.url, page("Balacera en Barranquitas"));
    http.serve(arrest.url, page("Detenido en Santo Tomé"));
    await pipeline.loadSources([AIRE]);
    http.serve(FEED, rss([robbery, shooting]));
    await scan(FEED);
    expect(await pipeline.feeds()).toMatchObject([{ url: FEED, scannedUntil: shooting.publishedAt }]);

    http.requests.length = 0;
    http.serve(FEED, rss([robbery, shooting, arrest]));
    await scan(FEED);

    expect(http.requests).toEqual([FEED, arrest.url]);
    expect((await pipeline.publications()).map((p) => p.url)).toEqual([robbery.url, shooting.url, arrest.url]);
    expect(await pipeline.feeds()).toMatchObject([{ url: FEED, scannedUntil: arrest.publishedAt }]);
  });

  it("keys each Publication by its normalized canonical URL, so the variants of one URL are one Publication", async () => {
    const lt10Rss = "https://www.lt10.com.ar/lt10.rss";
    const lt10Home = "https://www.lt10.com.ar/lt10-home.rss";
    const canonical = "https://www.lt10.com.ar/noticia/515320--atacaron-a-tiros";
    await pipeline.loadSources([
      {
        slug: "lt10",
        name: "LT10",
        type: "radio",
        feeds: [
          { kind: "rss", url: lt10Rss, schedule: "*/30 * * * *" },
          { kind: "rss", url: lt10Home, schedule: "0 * * * *" },
        ],
      },
    ]);
    const item = { title: "Atacaron a tiros", publishedAt: "2026-12-01T23:39:00.000Z" };
    http.serve(lt10Rss, rss([{ ...item, url: "https://lt10.com.ar:443/noticia/515320--atacaron-a-tiros" }]));
    http.serve(lt10Home, rss([{ ...item, url: `${canonical}?utm_source=rss&utm_medium=feed#comentarios` }]));
    http.serve("https://lt10.com.ar:443/noticia/515320--atacaron-a-tiros", page("Atacaron a tiros", canonical));
    http.serve(`${canonical}?utm_source=rss&utm_medium=feed#comentarios`, page("Atacaron a tiros", canonical));

    await scan(lt10Rss);
    await scan(lt10Home);

    expect((await pipeline.publications()).map((p) => p.url)).toEqual([canonical]);
  });

  it("a site that is down does not lose its Publications: their jobs wait minutes, not seconds, to try again", async () => {
    http.serve(FEED, rss([robbery]));
    http.serve(robbery.url, "", 503);
    await pipeline.loadSources([AIRE]);

    await scan(FEED);

    const [job] = await pipeline.jobs.findJobs("store-publication", {});
    expect(job).toMatchObject({ state: "retry", retryLimit: 8, retryBackoff: true });
    expect(await pipeline.publications()).toEqual([]);
  });

  it("ignores a canonical link that is not a web URL and keys the Publication by the URL it was fetched from", async () => {
    await pipeline.loadSources([AIRE]);
    http.serve(FEED, rss([robbery]));
    http.serve(robbery.url, page(robbery.title, "javascript:alert(document.domain)//https://www.airedesantafe.com.ar/x"));

    await scan(FEED);

    expect((await pipeline.publications()).map((p) => p.url)).toEqual([robbery.url]);
  });

  it.each([
    ["JSON-LD", '<script type="application/ld+json">{"dateModified":"2025-06-30T09:00:00-03:00","datePublished":"2025-06-29T18:30:00-03:00"}</script>'],
    ["a meta tag", '<meta name="article:published_time" content="2025-06-29T21:30:00.000Z" data-next-head=""/>'],
    ["a time without its offset, read as Santa Fe's", '<script type="application/ld+json">{"datePublished": "2025-06-29T18:30:00"}</script>'],
  ])("dates a Publication whose feed gives no date by its own page: %s", async (_, declaration) => {
    await pipeline.loadSources([AIRE]);

    await pipeline.storePublication({ url: robbery.url, sourceSlug: "aire", content: `<html><head>${declaration}</head></html>` });

    expect(await pipeline.publications()).toMatchObject([{ publishedAt: "2025-06-29T21:30:00.000Z" }]);
  });

  it("a page that declares only its day is dated that day in Santa Fe, and one with no readable date stays undated", async () => {
    await pipeline.loadSources([AIRE]);

    await pipeline.storePublication({ url: robbery.url, sourceSlug: "aire", content: '<script>{"datePublished":"2025-06-29"}</script>' });
    await pipeline.storePublication({ url: shooting.url, sourceSlug: "aire", content: '<script>{"datePublished":"ayer"}</script>' });

    // Noon in Santa Fe: midnight UTC would be the evening before there.
    expect((await pipeline.publications()).map((p) => p.publishedAt)).toEqual(["2025-06-29T15:00:00.000Z", null]);
  });

  it.each([
    ["a space instead of the T", '"datePublished":"2025-06-29 18:30:00"', "2025-06-29T21:30:00.000Z"],
    ["an offset with no colon", '"datePublished":"2025-06-29T18:30:00-0300"', "2025-06-29T21:30:00.000Z"],
    ["an ambiguous day and month", '"datePublished":"06/07/2025"', null],
    ["a day that does not exist", '"datePublished":"2025-02-30"', null],
    ["an unreadable date, though a related note has one", '"datePublished":"06/07/2025"},{"datePublished":"2026-12-20T10:00:00Z"', null],
    ["only its day, though a related note of another day has a time", '"datePublished":"2025-06-29"},{"datePublished":"2026-12-20T10:00:00Z"', "2025-06-29T15:00:00.000Z"],
    ["its day first and then its time", '"datePublished":"2025-06-29"},{"datePublished":"2025-06-29T23:30:00-03:00"', "2025-06-30T02:30:00.000Z"],
  ])("reads a page's date the same in any time zone: %s", async (_, declared, publishedAt) => {
    const machineZone = process.env.TZ;
    await pipeline.loadSources([AIRE]);
    try {
      for (const [i, zone] of ["UTC", "Asia/Tokyo", "America/Los_Angeles"].entries()) {
        process.env.TZ = zone;
        await pipeline.storePublication({ url: `${robbery.url}${i}`, sourceSlug: "aire", content: `<script>[{${declared}}]</script>` });
      }
      expect(new Date("2025-06-29T12:00:00Z").getTimezoneOffset()).toBe(420);
    } finally {
      if (machineZone === undefined) delete process.env.TZ;
      else process.env.TZ = machineZone;
    }

    expect((await pipeline.publications()).map((p) => p.publishedAt)).toEqual([publishedAt, publishedAt, publishedAt]);
  });

  it("stores the page an ID walk already fetched, keyed by its canonical URL, without fetching it again", async () => {
    const walk = "https://www.lt10.com.ar/noticia/{id}--x";
    await pipeline.loadSources([
      {
        slug: "lt10",
        name: "LT10",
        type: "radio",
        feeds: [
          {
            kind: "lt10-id-walk",
            url: walk,
            schedule: "*/10 * * * *",
            startId: 515320,
            batchSize: 5,
            maxMisses: 2,
            sections: ["locales"],
          },
        ],
      },
    ]);
    http.serve("https://www.lt10.com.ar/noticia/515320--x", recorded("lt10-note-515320.html"));
    http.serve("https://www.lt10.com.ar/noticia/515321--x", recorded("lt10-not-found.html"));
    http.serve("https://www.lt10.com.ar/noticia/515322--x", recorded("lt10-not-found.html"));

    await scan(walk);

    // Three IDs walked and two probes past the misses; the note itself is not fetched again.
    expect(http.requests.filter((url) => url.endsWith("515320--x"))).toHaveLength(1);
    expect(http.requests).toHaveLength(5);
    expect(await pipeline.publications()).toEqual([
      {
        url: "https://www.lt10.com.ar/noticia/515320--atacaron-a-tiros-a-dos-hombres-en-barrio-zaspe-hay-detenidos-",
        sourceSlug: "lt10",
        title: "Atacaron a tiros a dos hombres en barrio Zaspe: hay detenidos",
        publishedAt: "2026-12-01T23:39:00.000Z",
        content: recorded("lt10-note-515320.html").toString("utf8"),
        fetchedAt: expect.any(String),
      },
    ]);
    expect(await pipeline.feeds()).toMatchObject([{ url: walk, scannedUntil: "515320" }]);
  });

  it("loading the configuration again keeps each feed's mark and drops the feeds no longer configured", async () => {
    const santaFe = "https://www.airedesantafe.com.ar/rss/pages/santa-fe.xml";
    await pipeline.loadSources([
      { ...AIRE, feeds: [...AIRE.feeds, { kind: "rss", url: santaFe, schedule: "0 * * * *" }] },
    ]);
    http.serve(FEED, rss([robbery]));
    http.serve(robbery.url, page("Robo en Candioti"));
    await scan(FEED);

    await pipeline.loadSources([AIRE]);

    expect(await pipeline.feeds()).toEqual([
      { kind: "rss", url: FEED, schedule: "0 * * * *", sourceSlug: "aire", scannedUntil: robbery.publishedAt, lastScannedAt: expect.any(String) },
    ]);
  });
});
