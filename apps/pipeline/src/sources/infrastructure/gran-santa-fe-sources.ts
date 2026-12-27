import type { Source } from "../domain/source.ts";
import { NO_SECTION } from "../domain/source-check.ts";

/**
 * The historical load: the 24 months from 2024-12-01 up to 2026-12-01, at midnight in Santa Fe (UTC-3). Its
 * Publications are assessed by the `backfill` command, on its own budget; later ones by the jobs, on the
 * month's. A Source added from now on starts at the date it is added, so its `since` is that date.
 */
export const GRAN_SANTA_FE_HISTORY = { since: "2024-12-01T03:00:00.000Z", until: "2026-12-01T03:00:00.000Z" };
const HISTORY_SINCE = GRAN_SANTA_FE_HISTORY.since;

/**
 * The MVP Sources of Gran Santa Fe, from priority 1 of `docs/gran-santa-fe-sources-survey.md`.
 * Adding a Source with RSS or a sitemap only takes an entry here.
 */
export const GRAN_SANTA_FE_SOURCES: Source[] = [
  {
    slug: "aire",
    name: "Aire de Santa Fe",
    type: "portal",
    feeds: [
      // Each section feed covers 1 to 2 days: read hourly.
      { kind: "rss", url: "https://www.airedesantafe.com.ar/rss/pages/policiales.xml", schedule: "0 * * * *" },
      { kind: "rss", url: "https://www.airedesantafe.com.ar/rss/pages/santa-fe.xml", schedule: "5 * * * *" },
      // One sitemap per month, refreshed around 04:10.
      {
        kind: "sitemap",
        url: "https://www.airedesantafe.com.ar/sitemap/news-full/sitemap-index.xml",
        historical: true,
        schedule: "30 5 * * *",
        // Some notes come out under no section, robberies in the city among them (seen 2026-12-27 by `check-sources`).
        sections: ["policiales", "santa-fe", "judiciales", NO_SECTION],
        since: HISTORY_SINCE,
      },
    ],
  },
  {
    slug: "el-litoral",
    name: "El Litoral",
    type: "newspaper",
    feeds: [
      // No RSS: the Google News sitemap covers the last ~48 h.
      {
        kind: "sitemap",
        url: "https://www.ellitoral.com/sitemaps/sitemap_google_news.xml",
        schedule: "10 * * * *",
        sections: ["sucesos", "area-metropolitana"],
        since: HISTORY_SINCE,
      },
      // One sitemap per third of a month since 2004. 1-20 Dec 2024 was missing until they published it (seen 2026-12-23).
      {
        kind: "sitemap",
        url: "https://www.ellitoral.com/sitemaps/index_news.xml",
        historical: true,
        schedule: "45 5 * * *",
        sections: ["sucesos", "area-metropolitana"],
        since: HISTORY_SINCE,
      },
    ],
  },
  {
    slug: "lt10",
    name: "LT10",
    type: "radio",
    feeds: [
      // Only 5 items, about 2 hours: read every 30 minutes.
      { kind: "rss", url: "https://www.lt10.com.ar/lt10.rss", schedule: "*/30 * * * *" },
      // ID 451000 is from 2024-11-26. 300 IDs at one request per second fit in the 10 minutes between scans.
      {
        kind: "lt10-id-walk",
        url: "https://www.lt10.com.ar/noticia/{id}--x",
        historical: true,
        schedule: "*/10 * * * *",
        startId: 451_000,
        batchSize: 300,
        maxMisses: 50,
        // Until about April 2026 the crime notes were in `sucesos` and the local ones in `interes-general`.
        sections: ["policiales", "judiciales", "locales", "sucesos", "interes-general"],
      },
    ],
  },
  {
    slug: "uno",
    name: "Uno Santa Fe",
    type: "newspaper",
    feeds: [
      // /rss/pages/, not /rss/policiales.xml, which froze in 2019. Covers ~6 days.
      { kind: "rss", url: "https://www.unosantafe.com.ar/rss/pages/policiales.xml", schedule: "20 */2 * * *" },
      {
        kind: "sitemap",
        url: "https://www.unosantafe.com.ar/sitemap/news-full/sitemap-index.xml",
        historical: true,
        schedule: "15 5 * * *",
        sections: ["policiales", "santa-fe", "judiciales", NO_SECTION],
        since: HISTORY_SINCE,
      },
    ],
  },
  {
    slug: "el-santotomesino",
    name: "El Santotomesino",
    type: "newspaper",
    feeds: [
      // The category feed returns its whole archive since 2017 (~12 MB): read it seldom.
      {
        kind: "rss",
        url: "https://www.elsantotomesino.com.ar/seccion/policiales/feed/",
        historical: true,
        schedule: "40 */3 * * *",
        since: HISTORY_SINCE,
      },
    ],
  },
  {
    slug: "humanews",
    name: "Humanews",
    type: "portal",
    feeds: [
      // 30 items, about a week.
      { kind: "rss", url: "https://humanews.info/rss.xml", schedule: "25 */2 * * *" },
      // Every note since September 2026, all under /n/. Read from the month before the Source was added.
      {
        kind: "sitemap",
        url: "https://humanews.info/sitemap.xml",
        historical: true,
        schedule: "0 6 * * *",
        sections: ["n"],
        since: "2026-11-24T03:00:00.000Z",
      },
    ],
  },
];
