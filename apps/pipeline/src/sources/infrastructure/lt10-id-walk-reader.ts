import { type HttpClient, HttpError } from "../../http/http-client.ts";
import type { FeedReader } from "../domain/ports.ts";
import type { DiscoveredPublication, Lt10IdWalkFeed } from "../domain/source.ts";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const decode = (text: string) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();

/** "Martes 01 de Diciembre de 2026 - 20:39 hs", in Argentina's time (UTC-3, no daylight saving). */
function publishedAt(html: string): string | undefined {
  const match = /class=['"]date-post['"][^>]*>[^<]*?(\d{1,2}) de (\p{L}+) de (\d{4}) - (\d{1,2}):(\d{2})/iu.exec(html);
  if (!match) return undefined;
  const [, day, monthName, year, hour, minute] = match;
  const month = MONTHS.indexOf(monthName!.toLowerCase());
  if (month < 0) return undefined;
  return new Date(Date.UTC(Number(year), month, Number(day), Number(hour) + 3, Number(minute))).toISOString();
}

const sectionOf = (html: string) => /class=['"]categorie-post['"][^>]*>\s*<a[^>]*href=['"]\/seccion\/([^'"/?#]+)/i.exec(html)?.[1];

const titleOf = (html: string) => {
  const title = /<meta[^>]*property=['"]og:title['"][^>]*content=['"]([^'"]*)['"]/i.exec(html)?.[1];
  return title ? decode(title) : undefined;
};

/** LT10 answers 200 with a "Página no encontrada" page for an ID it does not have. */
const isMissing = (status: number, html: string) => status === 404 || /<title>\s*Página no encontrada/i.test(html);

/**
 * Walks LT10's notes by ID after the mark. The page is already fetched to learn its section, so each
 * kept note carries its content. The mark moves to the last note that exists, so missing IDs at the
 * head are asked again on the next scan, when they may have been published.
 */
export function lt10IdWalkReader(http: HttpClient): FeedReader<Lt10IdWalkFeed> {
  return {
    async read(feed, scannedUntil) {
      const first = scannedUntil === null ? feed.startId : Number(scannedUntil) + 1;
      const discovered: DiscoveredPublication[] = [];
      let lastFound: number | undefined;
      let misses = 0;
      for (let id = first; id < first + feed.batchSize && misses < feed.maxMisses; id++) {
        const url = feed.url.replace("{id}", String(id));
        const response = await http.get(url);
        const html = response.body.toString("utf8");
        if (isMissing(response.status, html)) {
          misses++;
          continue;
        }
        if (response.status >= 400) throw new HttpError(url, response.status);
        misses = 0;
        lastFound = id;
        const section = sectionOf(html);
        if (section && feed.sections.includes(section)) {
          discovered.push({ url, title: titleOf(html), publishedAt: publishedAt(html), content: html });
        }
      }
      return { discovered, scannedUntil: lastFound === undefined ? scannedUntil : String(lastFound) };
    },
  };
}
