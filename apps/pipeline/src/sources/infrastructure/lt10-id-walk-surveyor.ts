import type { HttpClient } from "../../http/http-client.ts";
import type { FeedSurveyor } from "../domain/ports.ts";
import type { Lt10IdWalkFeed } from "../domain/source.ts";
import { FeedUnreadable, type PeriodSurvey, type SurveyedNote } from "../domain/source-check.ts";
import { fetchLt10Note, publishedAt, sectionInPage, titleOf } from "./lt10-page.ts";

/** A note found, and when it was published. IDs grow with time, so a few of them tell where any date falls. */
type Landmark = { id: number; date: string };

/** How far past an ID that LT10 does not have a note is looked for, before taking it for one past the newest. */
const GAP_PROBES = [0, 1, 2, 5, 10, 25, 50, 100];
/** The first step of the search for the newest note, doubled each time: about ten days of notes. */
const FIRST_STEP = 1024;
/** A page may fail for good, but from this share of those asked on, and at least this many, the site is what fails. */
const MAX_FAILED_SHARE = 0.2;
const MIN_FAILED = 5;
/** How close, in IDs, the search for a date gets: about a quarter of a day. */
const CLOSE_ENOUGH = 25;

/**
 * Samples LT10's notes by ID, evenly spread over each period. Its feed cannot list what it discards: the section is
 * only in each page, so it reads some instead of all. How many notes a period has comes from the IDs at its ends.
 */
export function lt10IdWalkSurveyor(http: HttpClient): FeedSurveyor<Lt10IdWalkFeed> {
  const landmarksOf = new Map<string, Landmark[]>();
  let asked = 0;
  let failed = 0;

  /** The note, or `undefined` when LT10 has none or its page fails; it throws once too many do. */
  async function noteAt(feed: Lt10IdWalkFeed, id: number): Promise<(SurveyedNote & Landmark) | undefined> {
    asked++;
    try {
      return await readNote(feed, id);
    } catch (error) {
      failed++;
      if (failed >= MIN_FAILED && failed / asked >= MAX_FAILED_SHARE) throw error;
      return undefined;
    }
  }

  async function readNote(feed: Lt10IdWalkFeed, id: number): Promise<(SurveyedNote & Landmark) | undefined> {
    const page = await fetchLt10Note(http, feed, id);
    if (!page) return undefined;
    const date = publishedAt(page.html);
    if (!date) throw new FeedUnreadable(`the date of ${page.url} cannot be read any more`);
    return { id, url: page.url, date, publishedAt: date, title: titleOf(page.html), section: sectionInPage(page.html), content: page.html };
  }

  /** The first note found from this ID on and before `end`. */
  async function landmarkFrom(feed: Lt10IdWalkFeed, id: number, end = Infinity): Promise<Landmark | undefined> {
    for (const probe of GAP_PROBES) {
      if (id + probe >= end) return undefined;
      const note = await noteAt(feed, id + probe);
      if (note) return { id: note.id, date: note.date };
    }
    return undefined;
  }

  /** The first note of the walk and, give or take, the newest one. */
  async function landmarks(feed: Lt10IdWalkFeed): Promise<Landmark[]> {
    const known = landmarksOf.get(feed.url);
    if (known) return known;
    const first = await landmarkFrom(feed, feed.startId);
    if (!first) throw new FeedUnreadable(`there is no note at ${feed.url} from ID ${feed.startId} on`);
    const found = [first];
    let end: number;
    for (let step = FIRST_STEP; ; step *= 2) {
      const next = await landmarkFrom(feed, found.at(-1)!.id + step);
      if (!next) {
        end = found.at(-1)!.id + step;
        break;
      }
      found.push(next);
    }
    while (end - found.at(-1)!.id > 1) {
      const middle = Math.floor((found.at(-1)!.id + end) / 2);
      const next = await landmarkFrom(feed, middle, end);
      if (next) found.push(next);
      else end = middle;
    }
    landmarksOf.set(feed.url, found);
    return found;
  }

  /** About the first ID published from this date on; past the newest one when there is none yet. */
  async function idAt(feed: Lt10IdWalkFeed, date: string): Promise<number> {
    const known = await landmarks(feed);
    if (date <= known[0]!.date) return known[0]!.id;
    if (date > known.at(-1)!.date) return known.at(-1)!.id + 1;
    let after = known.findIndex((landmark) => landmark.date >= date);
    let [low, high] = [known[after - 1]!, known[after]!];
    // Notes come at a fairly even pace, so the date says where to look; every other try halves the range, in case they did not.
    for (let turn = 0; high.id - low.id > CLOSE_ENOUGH; turn++) {
      const share = turn % 2 === 0 ? (Date.parse(date) - Date.parse(low.date)) / (Date.parse(high.date) - Date.parse(low.date)) : 0.5;
      const guess = Math.min(high.id - 1, Math.max(low.id + 1, Math.round(low.id + share * (high.id - low.id))));
      const found = await landmarkFrom(feed, guess, high.id);
      if (!found) {
        high = { id: guess, date: high.date };
        continue;
      }
      after = known.findIndex(({ id }) => id > found.id);
      known.splice(after, 0, found);
      if (found.date < date) low = found;
      else high = found;
    }
    return high.id;
  }

  return {
    async survey(feed, periods, { notesPerPeriod, isKept }) {
      const known = await landmarks(feed);
      const surveyed: PeriodSurvey[] = [];
      for (const period of periods) {
        const from = await idAt(feed, period.from);
        const ids = (await idAt(feed, period.to)) - from;
        const asked = Math.min(ids, notesPerPeriod);
        const notes: SurveyedNote[] = [];
        for (let i = 0; i < asked; i++) {
          const note = await noteAt(feed, from + Math.floor(((i + 0.5) * ids) / asked));
          // Only the pages that will be read are kept, as each is over 100 KB.
          if (note) notes.push(isKept(note) ? note : { ...note, content: undefined });
        }
        // Some IDs were never published or are gone: the sample says how many.
        surveyed.push({ period, notes, total: asked === 0 ? 0 : Math.round((ids * notes.length) / asked) });
      }
      return { isSample: true, listed: surveyed.reduce((total, { notes }) => total + notes.length, 0), undated: 0, oldest: known[0]!.date, newest: known.at(-1)!.date, periods: surveyed };
    },
  };
}
