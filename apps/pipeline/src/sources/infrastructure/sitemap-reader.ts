import { gunzipSync } from "node:zlib";
import { type HttpClient, HttpError } from "../../http/http-client.ts";
import type { FeedReader } from "../domain/ports.ts";
import type { SitemapFeed } from "../domain/source.ts";
import { isoDate, parseXml, sinceMark, textOf, type XmlNode } from "./xml.ts";

type Entry = { url: string; date?: string; title?: string; publishedAt?: string };

const isGzip = (body: Buffer) => body[0] === 0x1f && body[1] === 0x8b;

function urlEntries(document: XmlNode): Entry[] {
  const urls = ((document.urlset as XmlNode | undefined)?.url as XmlNode[] | undefined) ?? [];
  return urls.flatMap((entry) => {
    const url = textOf(entry.loc);
    if (!url) return [];
    // Google News sitemaps add the title and publication date under <news:news>.
    const news = entry.news as XmlNode | undefined;
    const publishedAt = isoDate(textOf(news?.publication_date));
    return [{ url, date: isoDate(textOf(entry.lastmod)) ?? publishedAt, title: textOf(news?.title), publishedAt }];
  });
}

const sectionOf = (url: string) => new URL(url).pathname.split("/")[1] ?? "";

/**
 * Generic sitemap reader. In a sitemap index it only follows the sitemaps modified at or after the
 * mark (or `since`, before the first scan), and of their URLs keeps the ones not older than it, in
 * the configured sections. The mark moves to the newest URL date seen.
 */
export function sitemapReader(http: HttpClient): FeedReader<SitemapFeed> {
  async function fetchXml(url: string) {
    const response = await http.get(url);
    if (response.status >= 400) throw new HttpError(url, response.status);
    // Monthly sitemaps come as .xml.gz files, served as is rather than with a gzip Content-Encoding.
    const body = isGzip(response.body) ? gunzipSync(response.body) : response.body;
    return parseXml(body.toString("utf8"));
  }

  return {
    async read(feed, scannedUntil) {
      const from = scannedUntil ?? feed.since ?? null;
      const root = await fetchXml(feed.url);
      const children = ((root.sitemapindex as XmlNode | undefined)?.sitemap as XmlNode[] | undefined) ?? [];
      const entries = urlEntries(root);
      for (const child of children) {
        const loc = textOf(child.loc);
        const modified = isoDate(textOf(child.lastmod));
        if (!loc || (from && modified && modified < from)) continue;
        entries.push(...urlEntries(await fetchXml(loc)));
      }
      const { kept, scannedUntil: mark } = sinceMark(entries, from);
      const sections = feed.sections;
      return {
        discovered: kept
          .filter(({ url }) => !sections || sections.includes(sectionOf(url)))
          .map(({ url, title, publishedAt }) => ({ url, title, publishedAt })),
        scannedUntil: mark,
      };
    },
  };
}
