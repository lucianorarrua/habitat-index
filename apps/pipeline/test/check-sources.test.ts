import { beforeEach, describe, expect, it } from "vitest";
import { UsageError } from "../src/cli-errors.ts";
import { createSourceCheck } from "../src/composition.ts";
import type { HttpClient } from "../src/http/http-client.ts";
import { retrying } from "../src/http/retrying.ts";
import { keywordFilter } from "../src/incidents/index.ts";
import { checkRequestFrom } from "../src/settings.ts";
import { checkSummaryText, feedReportText } from "../src/source-check-text.ts";
import { type Feed, type FeedReport, GRAN_SANTA_FE_CHECK_SETTINGS, GRAN_SANTA_FE_HISTORY, GRAN_SANTA_FE_SOURCES, NO_SECTION, type Source, type SourceCheckSettings } from "../src/sources/index.ts";
import { recorded } from "./contracts/fixtures.ts";
import { fakeHttp, rss } from "./fake-http.ts";

const SITE = "https://news.example.com";
const NOW = new Date("2026-12-20T15:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS).toISOString();

const BODY = "Un hombre fue asaltado en la esquina de Mitre y San Martín cuando volvía de trabajar. ".repeat(5);
const notePage = ({ title = "Asaltaron a un hombre en barrio Sur", date = "2026-12-19T10:00:00-03:00", body = BODY } = {}) =>
  `<html><head><script type="application/ld+json">{"datePublished":"${date}"}</script></head><body><article><h1>${title}</h1><p>${body}</p></article></body></html>`;

const sitemap = (notes: { url: string; date: string }[]) =>
  `<?xml version="1.0"?><urlset>${notes.map(({ url, date }) => `<url><loc>${url}</loc><lastmod>${date}</lastmod></url>`).join("")}</urlset>`;

const source = (slug: string, ...feeds: Feed[]): Source => ({ slug, name: slug, type: "portal", feeds });
const rssFeed = (url: string, more: Partial<Feed> = {}) => ({ kind: "rss", url, schedule: "0 * * * *", ...more }) as Feed;
const sitemapFeed = (sections: string[]): Feed => ({ kind: "sitemap", url: `${SITE}/sitemap.xml`, schedule: "0 5 * * *", historical: true, sections, since: "2026-10-01T03:00:00.000Z" });

const settings: SourceCheckSettings = { ...GRAN_SANTA_FE_CHECK_SETTINGS, feeds: {} };
const http = fakeHttp();
const check = (sources: Source[], { historySince, client = http.client, now = NOW, own = settings }: { historySince?: string; client?: HttpClient; now?: Date; own?: SourceCheckSettings } = {}) =>
  createSourceCheck({ http: client, filter: keywordFilter(), settings: own, now: () => now })(sources, { historySince });

/** What a report tells a person to look at. */
const alerts = ({ findings }: FeedReport) => findings.filter(({ status }) => status !== "ok").map(({ status, check, message }) => `${status} ${check}: ${message}`);

beforeEach(() => http.reset());

/** `perDay` notes a day of a section over the last `days`, from `skip` days ago back, each with its page. */
function serveNotes({ perDay, days, skip = 0, section = "policiales", slug = "robo-en-barrio-sur" }: { perDay: number; days: number; skip?: number; section?: string; slug?: string }) {
  return Array.from({ length: perDay * days }, (_, i) => {
    const url = `${SITE}/${section ? `${section}/` : ""}${slug}-n${i}`;
    http.serve(url, notePage());
    return { url, date: daysAgo(skip + (i + 0.5) / perDay) };
  });
}

describe("checking that the Sources still give their notes", () => {
  it("a feed that gives as many recent and whole notes as always is ok", async () => {
    http.serve(`${SITE}/sitemap.xml`, sitemap(serveNotes({ perDay: 3, days: 40 })));

    const [report] = await check([source("news", sitemapFeed(["policiales"]))]);

    expect(alerts(report!)).toEqual([]);
    expect(report!.status).toBe("ok");
    expect(report!.findings.map(({ check }) => check)).toEqual(["answers", "volume", "sections", "content"]);
  });

  it("a feed that is down, empty, changed its format or stopped is a failure, and the others are reported all the same", async () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ url: `${SITE}/n${i}`, title: "Asaltaron a un hombre", publishedAt: daysAgo(i / 5) }));
    for (const { url } of items) http.serve(url, notePage({ title: "Asaltaron a un hombre" }));
    http.serve(`${SITE}/down`, "", 503);
    http.serve(`${SITE}/empty`, rss([]));
    http.serve(`${SITE}/changed`, "<!doctype html><html><body><h1>Nuevo sitio</h1></body></html>");
    http.serve(`${SITE}/undated`, rss(items).replaceAll("pubDate", "fecha"));
    http.serve(`${SITE}/stopped`, rss(items.map((item) => ({ ...item, publishedAt: daysAgo(30) }))));
    http.serve(`${SITE}/good`, rss(items));

    const reports = await check([source("a", ...["down", "empty", "changed", "undated", "stopped"].map((name) => rssFeed(`${SITE}/${name}`))), source("b", rssFeed(`${SITE}/good`))]);

    expect(reports.map(({ url, status }) => [url.replace(`${SITE}/`, ""), status])).toEqual([
      ["down", "failure"],
      ["empty", "failure"],
      ["changed", "failure"],
      ["undated", "failure"],
      ["stopped", "failure"],
      ["good", "ok"],
    ]);
    const reason = (i: number) => alerts(reports[i]!)[0];
    expect(reason(0)).toContain("answered 503");
    expect(reason(1)).toContain("lists no notes");
    expect(reason(2)).toContain("not an RSS feed any more");
    expect(reason(3)).toContain("none of its 10 notes has a date");
    expect(reason(4)).toContain("over 3 days old");
  });

  it("a sitemap that answers a web page instead is a failure", async () => {
    http.serve(`${SITE}/sitemap.xml`, "<html><body>Mantenimiento</body></html>");

    const [report] = await check([source("news", sitemapFeed(["policiales"]))]);

    expect(alerts(report!)).toEqual([`failure answers: ${SITE}/sitemap.xml is not a sitemap any more`]);
  });

  it("a week with a sharp drop, or with no notes kept, is a warning that says how many are usual", async () => {
    const before = serveNotes({ perDay: 3, days: 33, skip: 7 });
    const other = serveNotes({ perDay: 5, days: 40, section: "deportes", slug: "gano-union" });
    http.serve(`${SITE}/sitemap.xml`, sitemap([...before, ...other, ...before.slice(0, 5).map(({ url }, i) => ({ url: `${url}-b`, date: daysAgo(i + 0.5) }))]));
    for (const { url } of before.slice(0, 5)) http.serve(`${url}-b`, notePage());
    const [dropped] = await check([source("news", sitemapFeed(["policiales"]))]);

    http.serve(`${SITE}/sitemap.xml`, sitemap([...before, ...other]));
    const [none] = await check([source("news", sitemapFeed(["policiales"]))]);

    expect(alerts(dropped!)).toEqual(["warning volume: week of 2026-12-13: only 5 notes kept, when 21 are usual"]);
    expect(alerts(none!)).toContain("warning volume: week of 2026-12-13: no notes kept, when 21 are usual");
  });

  it("still warns of a drop weeks after it happened, and of any week with no notes", async () => {
    const fallen = [...serveNotes({ perDay: 10, days: 7, skip: 28 }), ...serveNotes({ perDay: 1, days: 28, slug: "hurto-en-barrio-norte" })];
    http.serve(`${SITE}/sitemap.xml`, sitemap(fallen));
    const [dropped] = await check([source("news", sitemapFeed(["policiales"]))]);

    http.serve(`${SITE}/sitemap.xml`, sitemap(serveNotes({ perDay: 3, days: 35 }).filter(({ date }) => date >= daysAgo(14) || date < daysAgo(21))));
    const [gap] = await check([source("news", sitemapFeed(["policiales"]))]);

    expect(alerts(dropped!)).toEqual(["warning volume: week of 2026-12-13: only 7 notes kept, when 23 are usual"]);
    expect(alerts(gap!)).toEqual([expect.stringContaining("week of 2026-11-29: no notes kept")]);
  });

  it("a feed that stopped dating most of its notes is a warning", async () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ url: `${SITE}/n${i}`, title: "Asaltaron a un hombre en barrio Sur", publishedAt: daysAgo(i / 5) }));
    for (const { url } of items) http.serve(url, notePage());
    let left = 8;
    http.serve(`${SITE}/rss`, rss(items).replace(/<pubDate>.*?<\/pubDate>/g, (date) => (left-- > 0 ? "" : date)));

    const [report] = await check([source("news", rssFeed(`${SITE}/rss`))]);

    expect(alerts(report!)).toEqual(["warning answers: 8 of its 10 notes have no date that can be read"]);
  });

  it("notes with no date, an empty body or a title cut short are a warning, each named", async () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ url: `${SITE}/policiales/robo-n${i}`, date: daysAgo(i / 5) }));
    http.serve(`${SITE}/sitemap.xml`, sitemap(items));
    for (const { url } of items) http.serve(url, notePage({ title: "Asaltaron a un hombre en…", date: "", body: "" }));

    const [report] = await check([source("news", sitemapFeed(["policiales"]))]);

    expect(report!.status).toBe("warning");
    const content = alerts(report!).filter((alert) => alert.includes("content")).join("\n");
    expect(content).toContain("notes with no publication date: the last weeks (5 of 5)");
    expect(content).toContain("notes with an empty body");
    expect(content).toContain("notes with the title cut short");
  });

  it("a feed that cuts the titles its pages have whole is a warning", async () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ url: `${SITE}/n${i}`, title: "Asaltaron a un hombre en", publishedAt: daysAgo(i / 5) }));
    for (const { url } of items) http.serve(url, notePage());
    http.serve(`${SITE}/rss`, rss(items));

    const [report] = await check([source("news", rssFeed(`${SITE}/rss`))]);

    expect(alerts(report!)).toEqual([expect.stringContaining("notes with the title cut short")]);
  });

  it("one odd note among good ones is not a warning", async () => {
    const notes = serveNotes({ perDay: 3, days: 40 });
    http.serve(`${SITE}/sitemap.xml`, sitemap(notes));
    http.serve(notes[Math.floor(notes.filter(({ date }) => date >= daysAgo(35)).length / 2)]!.url, notePage({ body: "" }));

    const [report] = await check([source("news", sitemapFeed(["policiales"]))]);

    expect(report!.status).toBe("ok");
  });
});

describe("checking the sections of a Source", () => {
  it("names a kept section that is gone and one not kept whose headlines look like crimes", async () => {
    http.serve(`${SITE}/sitemap.xml`, sitemap(serveNotes({ perDay: 3, days: 40, section: "seguridad" })));

    const [report] = await check([source("news", sitemapFeed(["policiales"]))]);

    expect(alerts(report!)).toEqual(
      expect.arrayContaining([
        'warning sections: the section "policiales", which we keep, is in none of 105 notes',
        expect.stringMatching(/^warning sections: the section "seguridad", which we do not keep, looks like it holds crimes: 105 of 105 headlines/),
      ]),
    );
  });

  it("names the notes published under no section, which mix subjects, with fewer crimes among them", async () => {
    const kept = serveNotes({ perDay: 3, days: 40 });
    const loose = [...serveNotes({ perDay: 1, days: 30, section: "", slug: "corte-de-luz" }), ...serveNotes({ perDay: 1, days: 6, section: "", slug: "asaltaron-a-un-hombre" })];
    http.serve(`${SITE}/sitemap.xml`, sitemap([...kept, ...loose]));

    const [missed] = await check([source("news", sitemapFeed(["policiales"]))]);
    const [covered] = await check([source("news", sitemapFeed(["policiales", NO_SECTION]))]);

    expect(alerts(missed!)).toEqual([expect.stringContaining("the section (no section), which we do not keep, looks like it holds crimes: 6 of 36")]);
    expect(covered!.status).toBe("ok");
  });

  it("does not repeat a section that a person already decided to leave out", async () => {
    http.serve(`${SITE}/sitemap.xml`, sitemap([...serveNotes({ perDay: 3, days: 40 }), ...serveNotes({ perDay: 1, days: 40, section: "internacionales" })]));

    const [report] = await check([source("news", sitemapFeed(["policiales"]))], { own: { ...settings, reviewedSections: { internacionales: "abroad" } } });

    expect(report!.status).toBe("ok");
  });
});

describe("checking the history", () => {
  const historySince = "2024-12-01T03:00:00.000Z";
  const monthly = (section: string, months: string[], slug = "robo") =>
    months.flatMap((month) => Array.from({ length: 20 }, (_, i) => ({ url: `${SITE}/${section}/${slug}-${month}-n${i}`, date: `${month}-${String(Math.floor(i * 1.4) + 1).padStart(2, "0")}T12:00:00.000Z` })));
  const MONTHS = ["2024-12", ...Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, "0")}`), ...Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`)];
  const feed: Feed = { ...sitemapFeed(["policiales", "sucesos"]), since: historySince } as Feed;
  const anyPage: HttpClient = { get: async (url) => (url.endsWith(".xml") ? http.client.get(url) : (http.requests.push(url), { status: 200, url, body: Buffer.from(notePage()) })) };

  it("covers every month from December 2024, with a sample of pages of each", async () => {
    http.serve(`${SITE}/sitemap.xml`, sitemap([...monthly("policiales", MONTHS), ...monthly("sucesos", MONTHS)]));

    const [report] = await check([source("news", feed)], { historySince, client: anyPage });

    expect(report!.status).toBe("ok");
    const volume = report!.findings.find(({ scope, check }) => scope === "history" && check === "volume")!;
    expect([...volume.message.matchAll(/\d{4}-\d{2}(?= )/g)].map(([month]) => month)).toEqual(MONTHS);
    for (const month of MONTHS) expect(http.requests.filter((url) => url.includes(`robo-${month}`)).length).toBeGreaterThanOrEqual(1);
  });

  it("names the months a kept section has no notes in, and the ones with a sharp drop", async () => {
    http.serve(`${SITE}/sitemap.xml`, sitemap([...monthly("policiales", MONTHS), ...monthly("sucesos", MONTHS.filter((month) => month < "2025-03" || month > "2025-06")), ...monthly("deportes", MONTHS, "gano-union")].filter(({ url }) => !url.includes("policiales/robo-2025-05"))));

    const [report] = await check([source("news", feed)], { historySince, client: anyPage });

    expect(alerts(report!)).toEqual([
      "warning volume: 2025-05: no notes kept, when 40 are usual",
      'warning sections: the section "policiales", which we keep, has no notes in 2025-05',
      'warning sections: the section "sucesos", which we keep, has no notes in 2025-03 to 2025-06',
    ]);
  });

  it("does not expect a section outside the time it existed", async () => {
    http.serve(`${SITE}/sitemap.xml`, sitemap([...monthly("sucesos", MONTHS.slice(0, 16)), ...monthly("policiales", MONTHS.slice(16))]));
    const sectionLives = { sucesos: { until: "2026-04-01T03:00:00.000Z" }, policiales: { since: "2026-04-01T03:00:00.000Z" } };

    const [report] = await check([source("news", feed)], { historySince, client: anyPage, own: { ...settings, sectionLives } });

    expect(report!.status).toBe("ok");
  });

  it("does not warn of a month that has just begun", async () => {
    http.serve(`${SITE}/sitemap.xml`, sitemap([...monthly("policiales", MONTHS), ...monthly("sucesos", MONTHS)]));

    const [report] = await check([source("news", feed)], { historySince, client: anyPage, now: new Date("2027-01-01T04:00:00.000Z") });

    expect(alerts(report!).filter((alert) => alert.includes("2027-01:"))).toEqual([]);
  });

  it("only looks at the history of the feeds that reach it, and only when asked", async () => {
    http.serve(`${SITE}/sitemap.xml`, sitemap(monthly("policiales", MONTHS)));
    http.serve(`${SITE}/rss`, rss([{ url: `${SITE}/n1`, title: "Robo", publishedAt: daysAgo(0.1) }]));
    const sources = [source("news", rssFeed(`${SITE}/rss`), feed)];

    const asked = await check(sources, { historySince, client: anyPage });
    const notAsked = await check(sources, { client: anyPage });

    expect(asked.map(({ findings }) => findings.some(({ scope }) => scope === "history"))).toEqual([false, true]);
    expect(notAsked.map(({ findings }) => findings.some(({ scope }) => scope === "history"))).toEqual([false, false]);
  });

  it("stops reading an index sorted by date once past the months asked, though the site just touched every sitemap", async () => {
    const months = [...MONTHS].reverse();
    const older = ["2024-11", "2024-10", "2024-09", "2024-08", "2024-07"];
    const child = (month: string) => `${SITE}/${month}.xml`;
    http.serve(`${SITE}/sitemap.xml`, `<sitemapindex>${[...months, ...older].map((month) => `<sitemap><loc>${child(month)}</loc><lastmod>${daysAgo(1)}</lastmod></sitemap>`).join("")}</sitemapindex>`);
    for (const month of [...months, ...older]) http.serve(child(month), sitemap([...monthly("policiales", [month]), ...monthly("sucesos", [month])]));

    const [report] = await check([source("news", feed)], { historySince, client: anyPage });

    expect(report!.status).toBe("ok");
    const read = http.requests.filter((url) => url.endsWith(".xml"));
    expect(read).toEqual([`${SITE}/sitemap.xml`, ...[...months, "2024-11", "2024-10", "2024-09"].map(child)]);
  });
});

describe("an index of sitemaps sorted from the oldest", () => {
  it("is read up to the newest one, even when an old note was just edited", async () => {
    const child = (name: string) => `${SITE}/${name}.xml`;
    const old = ["2010-08", "2010-09", "2010-10", "2010-11"];
    http.serve(`${SITE}/sitemap.xml`, `<sitemapindex>${[...old, "now"].map((name) => `<sitemap><loc>${child(name)}</loc><lastmod>${daysAgo(1)}</lastmod></sitemap>`).join("")}</sitemapindex>`);
    for (const name of old) http.serve(child(name), sitemap([1, 2, 3].map((day) => ({ url: `${SITE}/policiales/viejo-${name}-${day}`, date: name === "2010-08" && day === 1 ? daysAgo(1) : `${name}-0${day}T12:00:00.000Z` }))));
    http.serve(child("now"), sitemap(serveNotes({ perDay: 3, days: 35 })));

    const [report] = await check([source("news", sitemapFeed(["policiales"]))]);

    expect(report!.findings.find(({ check }) => check === "volume")!.message).toMatch(/2026-11-15 21, .*2026-12-13 22$/);
  });
});

describe("LT10's change of sections (recorded pages of 2025)", () => {
  /** Notes of 2025 as LT10 published them: 4 of `sucesos` and 8 of other sections. */
  const RECORDED = [452762, 456420, 457676, 461841, 463877, 467583, 471327, 473912, 476747, 477283, 479573, 482167];
  const newest = RECORDED.at(-1)!;
  /** The site as if it had one of the recorded notes at each ID: the last one before it. Past the newest there is none. */
  const lt10: HttpClient = {
    async get(url) {
      const id = Number(/noticia\/(\d+)--x/.exec(url)![1]);
      const note = id > newest ? undefined : (RECORDED.findLast((known) => known <= id) ?? RECORDED[0]);
      return { status: 200, url, body: recorded(note ? `lt10-note-${note}.html` : "lt10-not-found.html") };
    },
  };
  const now = new Date("2025-11-21T12:00:00.000Z");
  const configured = GRAN_SANTA_FE_SOURCES.flatMap(({ feeds }) => feeds).find((feed) => feed.kind === "lt10-id-walk")!;
  const checkLt10 = (sections: string[]) =>
    check([source("lt10", { ...configured, sections })], { historySince: GRAN_SANTA_FE_HISTORY.since, client: lt10, now, own: GRAN_SANTA_FE_CHECK_SETTINGS });

  it("with the sections configured before the fix, warns naming the one that is missing", async () => {
    const [report] = await checkLt10(["policiales", "judiciales", "locales"]);

    expect(report!.status).toBe("warning");
    expect(alerts(report!)).toContainEqual(expect.stringMatching(/^warning sections: the section "sucesos", which we do not keep, looks like it holds crimes/));
  });

  it("with the ones configured now, it does not", async () => {
    const [report] = await checkLt10(configured.sections);

    expect(alerts(report!).filter((alert) => alert.includes("which we do not keep"))).toEqual([]);
  });

  it("goes on when a few pages fail, and is a failure when most do", async () => {
    const failing = (every: number): HttpClient => {
      let asked = 0;
      return { get: async (url) => (++asked % every === 0 ? { status: 500, url, body: Buffer.from("") } : lt10.get(url)) };
    };

    const [some] = await check([source("lt10", configured)], { client: failing(15), now });
    const [most] = await check([source("lt10", configured)], { client: failing(2), now });

    expect(some!.status).not.toBe("failure");
    expect(alerts(most!)).toContainEqual(expect.stringMatching(/^failure answers: .*answered 500/));
  });

  it("is a failure when the section of its pages cannot be read any more", async () => {
    const redesigned: HttpClient = {
      async get(url) {
        const response = await lt10.get(url);
        return { ...response, body: Buffer.from(response.body.toString("utf8").replace("categorie-post", "seccion-nota")) };
      },
    };

    const [report] = await check([source("lt10", configured)], { client: redesigned, now });

    expect(report!.status).toBe("failure");
    expect(alerts(report!)).toContainEqual(expect.stringContaining("can be read"));
  });
});

describe("the check-sources command", () => {
  it("reads what to check, and refuses a Source that is not configured", () => {
    expect(checkRequestFrom([], ["lt10"])).toEqual({ history: false, source: undefined });
    expect(checkRequestFrom(["--history", "--source", "lt10"], ["lt10"])).toEqual({ history: true, source: "lt10" });
    expect(() => checkRequestFrom(["--source", "lt9"], ["lt10"])).toThrow(UsageError);
    expect(() => checkRequestFrom(["history"], ["lt10"])).toThrow(UsageError);
  });

  it("prints each feed's status with the reasons, and how many ended each way", () => {
    const report: FeedReport = {
      source: "lt10",
      url: "https://lt10.example",
      status: "warning",
      findings: [
        { check: "answers", scope: "recent", status: "ok", message: "newest note of today" },
        { check: "sections", scope: "history", status: "warning", message: "something is missing" },
      ],
    };

    expect(feedReportText(report)).toBe("WARNING lt10 https://lt10.example\n    answers: newest note of today\n  ! history sections: something is missing");
    expect(checkSummaryText([report])).toBe("1 feeds: 0 ok, 1 warning, 0 failure.");
  });

  it("asks again when a site fails in passing, and gives up on an error that lasts", async () => {
    let asked = 0;
    const flaky: HttpClient = { get: async (url) => ({ status: ++asked < 3 ? 502 : 200, url, body: Buffer.from("") }) };
    expect((await retrying(flaky, { waitsMs: [0, 0] }).get(SITE)).status).toBe(200);

    http.serve(SITE, "", 500);
    expect((await retrying(http.client, { waitsMs: [0, 0] }).get(SITE)).status).toBe(500);
    expect(http.requests).toHaveLength(3);
    http.reset();
    expect((await retrying(http.client, { waitsMs: [0, 0] }).get(SITE)).status).toBe(404);
    expect(http.requests).toHaveLength(1);
  });
});
