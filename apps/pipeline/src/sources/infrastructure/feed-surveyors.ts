import { getOk, type HttpClient } from "../../http/http-client.ts";
import type { FeedSurveyor, FeedSurveyors } from "../domain/ports.ts";
import type { RssFeed, SitemapFeed } from "../domain/source.ts";
import { FeedUnreadable, type SurveyedNote, surveyOf } from "../domain/source-check.ts";
import { lt10IdWalkSurveyor } from "./lt10-id-walk-surveyor.ts";
import { rssEntries } from "./rss-reader.ts";
import { childSitemaps, fetchSitemap, sectionInUrl, urlEntries } from "./sitemap-reader.ts";
import { parseXml, type XmlNode } from "./xml.ts";

/** Remembers what each URL gave, so that the recent check and the history's do not download the same document twice. */
function remembering<T>(fetch: (url: string) => Promise<T>): (url: string) => Promise<T> {
  const answers = new Map<string, Promise<T>>();
  return (url) => {
    const answer = answers.get(url) ?? fetch(url);
    answers.set(url, answer);
    return answer;
  };
}

function rssSurveyor(http: HttpClient): FeedSurveyor<RssFeed> {
  const notesOf = remembering(async (url): Promise<SurveyedNote[]> => {
    const document = parseXml((await getOk(http, url)).body.toString("utf8"));
    const channel = (document.rss as XmlNode | undefined)?.channel as XmlNode | undefined;
    if (!channel) throw new FeedUnreadable(`${url} is not an RSS feed any more`);
    const entries = rssEntries(channel);
    if (entries.length === 0 && channel.item) throw new FeedUnreadable(`no item of ${url} has a link`);
    return entries.map((entry) => ({ ...entry, publishedAt: entry.date }));
  });
  return { survey: async (feed, periods) => surveyOf(await notesOf(feed.url), periods) };
}

/** How many sitemaps in a row with only older notes say that the rest of the index, sorted by date, is older too. */
const OLDER_SITEMAPS = 3;

/**
 * Lists every note of the periods asked, of any section. A site may touch every sitemap of its index at once, back to 2008 in Uno's case, so their
 * `<lastmod>` does not always say which to skip: once it has read the ones of the periods asked and the next ones are
 * older, it stops. The middle note dates a sitemap, since an old note may have been edited yesterday.
 */
function sitemapSurveyor(http: HttpClient): FeedSurveyor<SitemapFeed> {
  const document = remembering(async (url) => {
    const root = await fetchSitemap(http, url);
    if (!("urlset" in root) && !("sitemapindex" in root)) throw new FeedUnreadable(`${url} is not a sitemap any more`);
    const notes = urlEntries(root).map((entry): SurveyedNote => ({ ...entry, section: sectionInUrl(entry.url) }));
    return { notes, children: childSitemaps(root) };
  });
  return {
    async survey(feed, periods) {
      const { notes, children } = await document(feed.url);
      const from = periods[0]!.from;
      const all = [...notes];
      let older = 0;
      let reached = false;
      for (const { url, modified } of children) {
        if (modified && modified < from) continue;
        const listed = (await document(url)).notes;
        all.push(...listed);
        const dates = listed.flatMap(({ date }) => date ?? []).sort();
        const middle = dates[Math.floor(dates.length / 2)];
        if (!middle) continue;
        if (middle >= from) [reached, older] = [true, 0];
        else older++;
        if (reached && older >= OLDER_SITEMAPS) break;
      }
      return surveyOf(all, periods);
    },
  };
}

export const feedSurveyors = (http: HttpClient): FeedSurveyors => ({
  rss: rssSurveyor(http),
  sitemap: sitemapSurveyor(http),
  "lt10-id-walk": lt10IdWalkSurveyor(http),
});
