import { type HttpClient, HttpError } from "../../http/http-client.ts";
import type { FeedReader } from "../domain/ports.ts";
import type { RssFeed } from "../domain/source.ts";
import { isoDate, parseXml, sinceMark, textOf, type XmlNode } from "./xml.ts";

type Entry = { url: string; title?: string; date?: string };

function rssEntries(channel: XmlNode): Entry[] {
  return ((channel.item as XmlNode[] | undefined) ?? []).flatMap((item) => {
    const url = textOf(item.link);
    return url ? [{ url, title: textOf(item.title), date: isoDate(textOf(item.pubDate)) }] : [];
  });
}

/**
 * Generic RSS 2.0 reader. A feed cannot be asked for "only what is new", so it reads the whole
 * document and keeps the items published at or after the mark (or `since`, before the first scan),
 * plus those with no readable date; the URL key makes the overlap harmless.
 */
export function rssReader(http: HttpClient): FeedReader<RssFeed> {
  return {
    async read(feed, scannedUntil) {
      const response = await http.get(feed.url);
      if (response.status >= 400) throw new HttpError(feed.url, response.status);
      const document = parseXml(response.body.toString("utf8"));
      const channel = (document.rss as XmlNode | undefined)?.channel as XmlNode | undefined;
      const entries = channel ? rssEntries(channel) : [];
      const { kept, scannedUntil: mark } = sinceMark(entries, scannedUntil ?? feed.since ?? null);
      return {
        discovered: kept.map(({ url, title, date }) => ({ url, title, publishedAt: date })),
        scannedUntil: mark,
      };
    },
  };
}
