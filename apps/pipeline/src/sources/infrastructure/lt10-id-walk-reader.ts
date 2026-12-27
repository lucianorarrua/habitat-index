import type { HttpClient } from "../../http/http-client.ts";
import type { FeedReader } from "../domain/ports.ts";
import type { DiscoveredPublication, Lt10IdWalkFeed } from "../domain/source.ts";
import { keepsSection } from "../domain/source-check.ts";
import { fetchLt10Note, publishedAt, sectionInPage, titleOf } from "./lt10-page.ts";

/** How far past a run of missing IDs the walk looks for a note, to tell a gap from the head. */
const PROBE_DISTANCES = [100, 1000];

/**
 * Walks LT10's notes by ID after the mark. The page is already fetched to learn its section, so each
 * kept note carries its content. After `maxMisses` missing IDs in a row it probes further on: if a
 * note exists there, the misses were a gap in the history and the mark moves past them; otherwise
 * they are the head, and the mark stays at the last note found so they are asked again next scan.
 */
export function lt10IdWalkReader(http: HttpClient): FeedReader<Lt10IdWalkFeed> {
  const page = (feed: Lt10IdWalkFeed, id: number) => fetchLt10Note(http, feed, id);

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
        if (keepsSection(feed.sections, sectionInPage(html))) {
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
