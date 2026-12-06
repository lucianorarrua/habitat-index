import { describe, expect, it } from "vitest";
import { rssReader } from "../../src/sources/index.ts";
import { fakeHttp } from "../fake-http.ts";
import { recorded } from "./fixtures.ts";

const AIRE = "https://www.airedesantafe.com.ar/rss/pages/policiales.xml";
const LT10 = "https://www.lt10.com.ar/lt10.rss";

describe("RSS reader contract (recorded responses)", () => {
  const http = fakeHttp();
  http.serve(AIRE, recorded("aire-policiales.rss.xml"));
  http.serve(LT10, recorded("lt10.rss.xml"));
  const reader = rssReader(http.client);

  it("reads each item's link, title and publication date (Aire, RFC 822 dates)", async () => {
    const { discovered, scannedUntil } = await reader.read({ kind: "rss", url: AIRE, schedule: "0 * * * *" }, null);

    expect(discovered).toEqual([
      {
        url: "https://www.airedesantafe.com.ar/policiales/rastreo-su-celular-robado-y-la-policia-recupero-un-telefono-y-una-computadora-santa-fe-n679007",
        title: "Rastreó su celular robado y la Policía recuperó un teléfono y una computadora en Santa Fe",
        publishedAt: "2026-12-03T21:08:00.000Z",
      },
      {
        url: "https://www.airedesantafe.com.ar/policiales/golpe-santa-fe-tres-detenidos-secuestro-mas-un-kilo-cocaina-tres-armas-fuego-y-215-municiones-n679005",
        title: "Golpe en Santa Fe: tres detenidos, secuestro de más de un kilo de cocaína, tres armas de fuego y 215 municiones",
        publishedAt: "2026-12-03T20:51:00.000Z",
      },
      {
        url: "https://www.airedesantafe.com.ar/policiales/santa-fe-robaron-un-estudio-juridico-metros-avenida-aristobulo-del-valle-n678952",
        title: "Santa Fe: robaron en un estudio jurídico a metros de avenida Aristóbulo del Valle",
        publishedAt: "2026-12-03T20:05:00.000Z",
      },
    ]);
    expect(scannedUntil).toBe("2026-12-03T21:08:00.000Z");
  });

  it("reads LT10's feed, with ISO dates and links on port 443", async () => {
    const { discovered } = await reader.read({ kind: "rss", url: LT10, schedule: "*/30 * * * *" }, null);

    expect(discovered.map(({ url, publishedAt }) => ({ url, publishedAt }))).toEqual([
      {
        url: "https://lt10.com.ar:443/noticia/515525--evacuaron-a-otra-familia-de-colastine-sur-mientras-avanza-la-construccion-de-modulos",
        publishedAt: "2026-12-03T20:12:27.000Z",
      },
      {
        url: "https://lt10.com.ar:443/noticia/515524--asi-se-vivio-en-el-brigadier-lopez-el-triunfo-de-colon",
        publishedAt: "2026-12-03T20:12:01.000Z",
      },
    ]);
  });

  it("keeps only the items not older than a day before the mark, to catch late arrivals, and never moves the mark back", async () => {
    const { discovered, scannedUntil } = await reader.read(
      { kind: "rss", url: AIRE, schedule: "0 * * * *" },
      "2026-12-04T20:51:00.000Z",
    );

    expect(discovered.map((p) => p.publishedAt)).toEqual(["2026-12-03T21:08:00.000Z", "2026-12-03T20:51:00.000Z"]);
    expect(scannedUntil).toBe("2026-12-04T20:51:00.000Z");
  });

  it("starts from `since` before the first scan, for a feed that returns its whole archive", async () => {
    const { discovered } = await reader.read(
      { kind: "rss", url: AIRE, schedule: "0 * * * *", since: "2026-12-03T21:00:00.000Z" },
      null,
    );

    expect(discovered.map((p) => p.publishedAt)).toEqual(["2026-12-03T21:08:00.000Z"]);
  });

  it("fails when the feed answers an error, leaving the mark untouched", async () => {
    await expect(
      reader.read({ kind: "rss", url: "https://www.airedesantafe.com.ar/rss/missing.xml", schedule: "0 * * * *" }, null),
    ).rejects.toThrow("answered 404");
  });
});
