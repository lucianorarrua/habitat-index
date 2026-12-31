import { getOk, type HttpClient } from "../../http/http-client.ts";
import type { FeedReader } from "../domain/ports.ts";
import type { RssFeed } from "../domain/source.ts";
import { isoDate, parseXml, sinceMark, textOf, type XmlNode } from "./xml.ts";

type RssEntry = { url: string; title?: string; date?: string };

export function rssEntries(channel: XmlNode): RssEntry[] {
  return ((channel.item as XmlNode[] | undefined) ?? []).flatMap((item) => {
    const url = textOf(item.link);
    return url ? [{ url, title: textOf(item.title), date: isoDate(textOf(item.pubDate)) }] : [];
  });
}

/**
 * Generic RSS 2.0 reader. A feed cannot be asked for "only what is new", so it reads the whole
 * document and keeps the items from a day before the mark on (or from `since`, before the first
 * scan); the URL key makes the overlap harmless.
 */
export function rssReader(http: HttpClient): FeedReader<RssFeed> {
  return {
    async read(feed, scannedUntil) {
      const response = await getOk(http, feed.url);
      const document = parseXml(response.body.toString("utf8"));
      const channel = (document.rss as XmlNode | undefined)?.channel as XmlNode | undefined;
      // A page in its place, such as a maintenance one, is not a feed with nothing new.
      if (channel === undefined) throw new Error(`${feed.url} did not answer with an RSS feed.`);
      const entries = rssEntries(channel);
      const { kept, scannedUntil: mark } = sinceMark(entries, scannedUntil, feed.since);
      return {
        discovered: kept.map(({ url, title, date }) => ({ url, title, publishedAt: date })),
        scannedUntil: mark,
        reachedEnd: true,
      };
    },
  };
}
