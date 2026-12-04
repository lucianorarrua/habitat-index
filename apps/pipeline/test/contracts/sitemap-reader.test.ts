import { describe, expect, it } from "vitest";
import { type SitemapFeed, sitemapReader } from "../../src/sources/index.ts";
import { fakeHttp } from "../fake-http.ts";
import { recorded } from "./fixtures.ts";

const AIRE_INDEX = "https://www.airedesantafe.com.ar/sitemap/news-full/sitemap-index.xml";
const AIRE_202612 = "https://www.airedesantafe.com.ar/sitemap/news-full/sitemap-202612.xml.gz";
const AIRE_202611 = "https://www.airedesantafe.com.ar/sitemap/news-full/sitemap-202611.xml.gz";
const EL_LITORAL = "https://www.ellitoral.com/sitemaps/sitemap_google_news.xml";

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
      { kind: "sitemap", url: EL_LITORAL, schedule: "0 * * * *", sections: ["sucesos", "area-metropolitana"] },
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

  it("without sections, keeps every URL", async () => {
    const { discovered } = await reader.read({ kind: "sitemap", url: EL_LITORAL, schedule: "0 * * * *" }, null);

    expect(discovered).toHaveLength(5);
  });
});
