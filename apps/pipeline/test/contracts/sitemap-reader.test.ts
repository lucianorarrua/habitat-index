import { describe, expect, it } from "vitest";
import { GRAN_SANTA_FE_SOURCES, type SitemapFeed, sitemapReader } from "../../src/sources/index.ts";
import { fakeHttp } from "../fake-http.ts";
import { recorded } from "./fixtures.ts";

const AIRE_INDEX = "https://www.airedesantafe.com.ar/sitemap/news-full/sitemap-index.xml";
const AIRE_202612 = "https://www.airedesantafe.com.ar/sitemap/news-full/sitemap-202612.xml.gz";
const AIRE_202611 = "https://www.airedesantafe.com.ar/sitemap/news-full/sitemap-202611.xml.gz";
const EL_LITORAL = "https://www.ellitoral.com/sitemaps/sitemap_google_news.xml";
const EL_LITORAL_INDEX = "https://www.ellitoral.com/sitemaps/index_news.xml";
const elLitoralNews = (name: string) => `https://www.ellitoral.com/sitemaps/news-${name}.xml`;
/** Before every URL of the recorded Google News sitemap, which covers the last ~48 h. */
const GOOGLE_NEWS_SINCE = "2026-12-01T00:00:00.000Z";

const EMPTY_URLSET = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>';

describe("sitemap reader contract (recorded responses)", () => {
  const http = fakeHttp();
  http.serve(AIRE_INDEX, recorded("aire-sitemap-index.xml"));
  http.serve(AIRE_202612, recorded("aire-sitemap-202612.xml.gz"));
  http.serve(EL_LITORAL, recorded("ellitoral-google-news.xml"));
  const reader = sitemapReader(http.client);

  const aire: SitemapFeed = {
    kind: "sitemap",
    url: AIRE_INDEX,
    schedule: "30 4 * * *",
    sections: ["policiales", "santa-fe"],
    since: "2026-12-02T00:00:00.000Z",
  };

  it("follows a monthly sitemap index into its gzipped sitemaps, skipping the months older than the mark", async () => {
    http.requests.length = 0;

    const { discovered } = await reader.read(aire, "2026-12-03T12:00:00.000Z");

    expect(http.requests).toEqual([AIRE_INDEX, AIRE_202612]);
    expect(http.requests).not.toContain(AIRE_202611);
    expect(discovered.map((p) => p.url)).toEqual([
      "https://www.airedesantafe.com.ar/policiales/inseguridad-santa-fe-el-video-un-robo-que-indigno-los-vecinos-el-norte-la-ciudad-n678906",
      "https://www.airedesantafe.com.ar/policiales/desbaratan-una-banda-narco-rosario-35-allanamientos-12-detenidos-y-el-secuestro-drogas-dinero-y-vehiculos-n678866",
      "https://www.airedesantafe.com.ar/santa-fe/se-espera-un-fin-semana-inestable-santa-fe-y-la-region-cuando-vuelven-las-lluvias-y-tormentas-n678896",
    ]);
  });

  it("keeps only the URLs of the configured sections and not older than a day before the mark", async () => {
    const { discovered, scannedUntil } = await reader.read(aire, "2026-12-03T20:00:00.000Z");

    expect(discovered.map((p) => p.url)).toEqual([
      "https://www.airedesantafe.com.ar/policiales/inseguridad-santa-fe-el-video-un-robo-que-indigno-los-vecinos-el-norte-la-ciudad-n678906",
      "https://www.airedesantafe.com.ar/santa-fe/se-espera-un-fin-semana-inestable-santa-fe-y-la-region-cuando-vuelven-las-lluvias-y-tormentas-n678896",
    ]);
    // Every URL is older than the mark, which never moves back.
    expect(scannedUntil).toBe("2026-12-03T20:00:00.000Z");
  });

  it("starts from `since` before the first scan, and moves the mark to the newest URL", async () => {
    const { discovered, scannedUntil } = await reader.read({ ...aire, since: "2026-12-03T00:00:00.000Z" }, null);

    expect(discovered.map((p) => p.url)).toEqual([
      "https://www.airedesantafe.com.ar/policiales/inseguridad-santa-fe-el-video-un-robo-que-indigno-los-vecinos-el-norte-la-ciudad-n678906",
    ]);
    // The newest URL of the whole sitemap, even one left out by section (deportes, 02:02).
    expect(scannedUntil).toBe("2026-12-03T02:02:08.000Z");
  });

  it("reads a Google News sitemap's title and publication date (El Litoral)", async () => {
    const { discovered } = await reader.read(
      { kind: "sitemap", url: EL_LITORAL, schedule: "0 * * * *", sections: ["sucesos", "area-metropolitana"], since: GOOGLE_NEWS_SINCE },
      null,
    );

    expect(discovered).toEqual([
      {
        url: "https://www.ellitoral.com/sucesos/operativo-defraudacion-pami-detenido-kilos-marihuana-secuestrados_0_uWn1wjxbA3.html",
        title: "Operativo por defraudación al Pami: un detenido y casi cinco kilos de marihuana secuestrados",
        publishedAt: "2026-12-03T23:05:19.000Z",
      },
      {
        url: "https://www.ellitoral.com/area-metropolitana/rioparana-municipalidaddesantafe-colastinenorte-techo-crecida-puertodesantafe-altoverde-colastinesur_0_kojsm1rUYq.html",
        title: "Crecida del río Paraná: ya son 318 las personas evacuadas y avanza el armado de módulos habitacionales en Colastiné Norte",
        publishedAt: "2026-12-03T23:18:46.000Z",
      },
      {
        url: "https://www.ellitoral.com/sucesos/acusaron-formalmente-chico-anos-ataque-escuela-calchaqui-atribucion-delitos-delictiva_0_WqwNUFMDzA.html",
        title: "Acusaron formalmente a un chico de 13 años por el ataque contra una escuela de Calchaquí",
        publishedAt: "2026-12-03T21:24:44.000Z",
      },
    ]);
  });

  it.each(["aire", "uno"])("keeps, as configured for %s, the court notes and the ones published under no section", async (slug) => {
    const configured = GRAN_SANTA_FE_SOURCES.find((source) => source.slug === slug)!.feeds.find((feed) => feed.kind === "sitemap")!;
    const http = fakeHttp();
    http.serve(configured.url, recorded("uno-sitemap-202612.xml"));

    const { discovered } = await sitemapReader(http.client).read(configured, null);

    // All but the one of `ovacion`, sports. Both sites run on the same CMS, whose URLs are alike.
    expect(discovered.map(({ url }) => new URL(url).pathname.replace(/[^/]*$/, ""))).toEqual(["/", "/judiciales/", "/policiales/"]);
  });

  it("without sections, keeps every URL", async () => {
    const { discovered } = await reader.read({ kind: "sitemap", url: EL_LITORAL, schedule: "0 * * * *", since: GOOGLE_NEWS_SINCE }, null);

    expect(discovered).toHaveLength(5);
  });

  it("follows only the El Litoral thirds of a month modified from a day before the mark on", async () => {
    const http = fakeHttp();
    http.serve(EL_LITORAL_INDEX, recorded("ellitoral-index-news.xml"));
    for (const name of ["2026-12-0", "2026-11-0", "2026-11-1"]) http.serve(elLitoralNews(name), EMPTY_URLSET);
    const feed: SitemapFeed = { kind: "sitemap", url: EL_LITORAL_INDEX, schedule: "45 5 * * *", since: "2024-12-01T03:00:00.000Z" };

    await sitemapReader(http.client).read(feed, "2026-11-15T12:00:00.000Z");

    // Every child of the real index carries a <lastmod>; 2026-11-2 (to the 10th) is older than the mark.
    expect(http.requests).toEqual([EL_LITORAL_INDEX, elLitoralNews("2026-12-0"), elLitoralNews("2026-11-0"), elLitoralNews("2026-11-1")]);
  });

  it("once there is a mark, does not follow a sitemap with no <lastmod>; before the first scan it does", async () => {
    const index = "https://example.com/sitemap-index.xml";
    const undated = "https://example.com/sitemap-undated.xml";
    const http = fakeHttp();
    http.serve(
      index,
      `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${undated}</loc></sitemap></sitemapindex>`,
    );
    http.serve(undated, EMPTY_URLSET);
    const reader = sitemapReader(http.client);
    const feed: SitemapFeed = { kind: "sitemap", url: index, schedule: "0 5 * * *", since: "2026-12-01T00:00:00.000Z" };

    await reader.read(feed, "2026-12-03T00:00:00.000Z");
    expect(http.requests).toEqual([index]);

    http.requests.length = 0;
    await reader.read(feed, null);
    expect(http.requests).toEqual([index, undated]);
  });

  it("skips a <loc> that is not a URL instead of failing the scan, and still moves the mark", async () => {
    const sitemap = "https://example.com/sitemap.xml";
    const good = "https://example.com/policiales/nota-1";
    const http = fakeHttp();
    http.serve(
      sitemap,
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>not a url</loc><lastmod>2026-12-03T10:00:00Z</lastmod></url>
        <url><loc>${good}</loc><lastmod>2026-12-03T09:00:00Z</lastmod></url>
      </urlset>`,
    );
    const feed: SitemapFeed = { kind: "sitemap", url: sitemap, schedule: "0 * * * *", sections: ["policiales"], since: "2026-12-01T00:00:00.000Z" };

    const { discovered, scannedUntil } = await sitemapReader(http.client).read(feed, null);

    expect(discovered.map((p) => p.url)).toEqual([good]);
    expect(scannedUntil).toBe("2026-12-03T10:00:00.000Z");
  });
});
