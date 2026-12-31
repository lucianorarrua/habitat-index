import { gunzipSync } from "node:zlib";
import { getOk, type HttpClient } from "../../http/http-client.ts";
import type { FeedReader } from "../domain/ports.ts";
import { keepsSection, NO_SECTION, type SitemapFeed } from "../domain/source.ts";
import { isoDate, parseXml, scanStart, sinceMark, textOf, type XmlNode } from "./xml.ts";

type SitemapEntry = { url: string; date?: string; title?: string; publishedAt?: string };

const isGzip = (body: Buffer) => body[0] === 0x1f && body[1] === 0x8b;

export function urlEntries(document: XmlNode): SitemapEntry[] {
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

/**
 * The URL's first path segment, or `NO_SECTION` for a note right under the site's root; `undefined` for a `<loc>`
 * that is not a URL, which is skipped rather than failing the scan.
 */
export function sectionInUrl(url: string): string | undefined {
  try {
    const [, first = "", ...rest] = new URL(url).pathname.split("/");
    return rest.length > 0 ? first : NO_SECTION;
  } catch {
    return undefined;
  }
}

export async function fetchSitemap(http: HttpClient, url: string): Promise<XmlNode> {
  const response = await getOk(http, url);
  // Monthly sitemaps come as .xml.gz files, served as is rather than with a gzip Content-Encoding.
  const body = isGzip(response.body) ? gunzipSync(response.body) : response.body;
  return parseXml(body.toString("utf8"));
}

/** The sitemaps a sitemap index lists. */
export function childSitemaps(document: XmlNode): { url: string; modified?: string }[] {
  const children = ((document.sitemapindex as XmlNode | undefined)?.sitemap as XmlNode[] | undefined) ?? [];
  return children.flatMap((child) => {
    const url = textOf(child.loc);
    return url ? [{ url, modified: isoDate(textOf(child.lastmod)) }] : [];
  });
}

/**
 * Generic sitemap reader. In a sitemap index it only follows the sitemaps modified from a day before
 * the mark on (or from `since`, before the first scan); once there is a mark, a sitemap with no
 * `<lastmod>` is not followed, since nothing says it holds anything new. Of their URLs it keeps the
 * ones in that window and in the configured sections. The mark moves to the newest URL date seen.
 */
export function sitemapReader(http: HttpClient): FeedReader<SitemapFeed> {
  /** Fails on a page in its place, such as a maintenance one, which is not a sitemap with nothing new. */
  async function readSitemap(url: string): Promise<XmlNode> {
    const document = await fetchSitemap(http, url);
    if (!("urlset" in document || "sitemapindex" in document)) throw new Error(`${url} did not answer with a sitemap.`);
    return document;
  }

  return {
    async read(feed, scannedUntil) {
      const root = await readSitemap(feed.url);
      const entries = urlEntries(root);
      const from = scanStart(scannedUntil, feed.since);
      for (const { url, modified } of childSitemaps(root)) {
        if (modified ? modified < from : scannedUntil !== null) continue;
        entries.push(...urlEntries(await readSitemap(url)));
      }
      const { kept, scannedUntil: mark } = sinceMark(entries, scannedUntil, feed.since);
      return {
        discovered: kept
          .filter(({ url }) => keepsSection(feed.sections, sectionInUrl(url)))
          .map(({ url, title, publishedAt }) => ({ url, title, publishedAt })),
        scannedUntil: mark,
        reachedEnd: true,
      };
    },
  };
}
