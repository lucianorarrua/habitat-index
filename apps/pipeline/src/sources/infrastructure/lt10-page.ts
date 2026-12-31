import { type HttpClient, HttpError } from "../../http/http-client.ts";
import type { Lt10IdWalkFeed } from "../domain/source.ts";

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
export function publishedAt(html: string): string | undefined {
  const match = /class=['"]date-post['"][^>]*>[^<]*?(\d{1,2}) de (\p{L}+) de (\d{4}) - (\d{1,2}):(\d{2})/iu.exec(html);
  if (!match) return undefined;
  const [, day, monthName, year, hour, minute] = match;
  const month = MONTHS.indexOf(monthName!.toLowerCase());
  if (month < 0) return undefined;
  return new Date(Date.UTC(Number(year), month, Number(day), Number(hour) + 3, Number(minute))).toISOString();
}

export const sectionInPage = (html: string) => /class=['"]categorie-post['"][^>]*>\s*<a[^>]*href=['"]\/seccion\/([^'"/?#]+)/i.exec(html)?.[1];

/** Whether a page is a note: a generic one, such as a maintenance page, has neither its section nor its date. */
export const isNotePage = (html: string) => /class=['"](?:categorie|date)-post['"]/i.test(html);

/** The title may hold the other kind of quote: content='Un "abuelo" entró a robar'. */
export const titleOf = (html: string) => {
  const title = /<meta[^>]*property=['"]og:title['"][^>]*content=(['"])(.*?)\1/i.exec(html)?.[2];
  return title ? decode(title) : undefined;
};

/** LT10 answers 200 with a "Página no encontrada" page for an ID it does not have. */
const isMissing = (status: number, html: string) => status === 404 || /<title>\s*Página no encontrada/i.test(html);

/** The page of the note with this ID, or `undefined` when LT10 has none. */
export async function fetchLt10Note(http: HttpClient, feed: Lt10IdWalkFeed, id: number): Promise<{ url: string; html: string } | undefined> {
  const url = feed.url.replace("{id}", String(id));
  const response = await http.get(url);
  const html = response.body.toString("utf8");
  if (isMissing(response.status, html)) return undefined;
  if (response.status >= 400) throw new HttpError(url, response.status);
  return { url, html };
}
