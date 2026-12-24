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

const sectionInPage = (html: string) => /class=['"]categorie-post['"][^>]*>\s*<a[^>]*href=['"]\/seccion\/([^'"/?#]+)/i.exec(html)?.[1];

/** The title may hold the other kind of quote: content='Un "abuelo" entró a robar'. */
const titleOf = (html: string) => {
  const title = /<meta[^>]*property=['"]og:title['"][^>]*content=(['"])(.*?)\1/i.exec(html)?.[2];
  return title ? decode(title) : undefined;
};

/** LT10 answers 200 with a "Página no encontrada" page for an ID it does not have. */
const isMissing = (status: number, html: string) => status === 404 || /<title>\s*Página no encontrada/i.test(html);

/** How far past a run of missing IDs the walk looks for a note, to tell a gap from the head. */
const PROBE_DISTANCES = [100, 1000];

/**
 * Walks LT10's notes by ID after the mark. The page is already fetched to learn its section, so each
 * kept note carries its content. After `maxMisses` missing IDs in a row it probes further on: if a
 * note exists there, the misses were a gap in the history and the mark moves past them; otherwise
 * they are the head, and the mark stays at the last note found so they are asked again next scan.
 */
export function lt10IdWalkReader(http: HttpClient): FeedReader<Lt10IdWalkFeed> {
  async function page(feed: Lt10IdWalkFeed, id: number) {
    const url = feed.url.replace("{id}", String(id));
    const response = await http.get(url);
    const html = response.body.toString("utf8");
    if (isMissing(response.status, html)) return undefined;
    if (response.status >= 400) throw new HttpError(url, response.status);
    return { url, html };
  }

  async function existsBeyond(feed: Lt10IdWalkFeed, id: number) {
    for (const distance of PROBE_DISTANCES) {
      if (await page(feed, id + distance)) return true;
    }
    return false;
  }

  return {
    async read(feed, scannedUntil) {
      const first = scannedUntil === null ? feed.startId : Number(scannedUntil) + 1;
      const discovered: DiscoveredPublication[] = [];
      let lastFound: number | undefined;
      let lastWalked = first - 1;
      let misses = 0;
      for (let id = first; id < first + feed.batchSize && misses < feed.maxMisses; id++) {
        lastWalked = id;
        const note = await page(feed, id);
        if (!note) {
          misses++;
          continue;
        }
        const { url, html } = note;
        misses = 0;
        lastFound = id;
        const section = sectionInPage(html);
        if (section && feed.sections.includes(section)) {
          discovered.push({ url, title: titleOf(html), publishedAt: publishedAt(html), content: html });
        }
      }
      if (misses >= feed.maxMisses && (await existsBeyond(feed, lastWalked))) {
        return { discovered, scannedUntil: String(lastWalked) };
      }
      return { discovered, scannedUntil: lastFound === undefined ? scannedUntil : String(lastFound) };
    },
  };
}
