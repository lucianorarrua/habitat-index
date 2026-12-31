import type { DiscoveredPublication, Feed, FeedScan, FeedState, Source } from "./source.ts";
import type { FeedSurvey, NotePage, Period, SurveyedNote } from "./source-check.ts";

export interface SourceRepository {
  /**
   * Makes `sources` the configured set: adds and updates them, keeping each kept feed's mark and date, and
   * drops the feeds no longer configured.
   */
  save(sources: Source[]): Promise<void>;
  feed(url: string): Promise<FeedState | undefined>;
  feeds(): Promise<FeedState[]>;
  /** Records how far a scan got. `startedAt` dates it, and is `null` for one that did not reach the end: the feed keeps its date. */
  markScanned(url: string, scannedUntil: string | null, startedAt: string | null): Promise<void>;
}

/** Reads a feed of a given kind, asking only for what is newer than `scannedUntil`. */
export interface FeedReader<F extends Feed = Feed> {
  read(feed: F, scannedUntil: string | null): Promise<FeedScan>;
}

export type FeedReaders = { [K in Feed["kind"]]: FeedReader<Extract<Feed, { kind: K }>> };

/** Where discovered Publications wait to be stored. */
export interface PublicationQueue {
  enqueue(publications: (DiscoveredPublication & { sourceSlug: string; historical?: boolean })[]): Promise<void>;
}

/** Lists what a feed's site publishes in some periods, also what the feed's reader discards. */
export interface FeedSurveyor<F extends Feed = Feed> {
  /**
   * `notesPerPeriod` is how many to sample in a site that cannot list them all; `isKept` tells whose page, when the
   * survey fetches it, is worth holding on to. Throws `FeedUnreadable` when it does not understand the site.
   */
  survey(feed: F, periods: Period[], options: { notesPerPeriod: number; isKept: (note: SurveyedNote) => boolean }): Promise<FeedSurvey>;
}

export type FeedSurveyors = { [K in Feed["kind"]]: FeedSurveyor<Extract<Feed, { kind: K }>> };

/** Reads a note's page as the pipeline does, fetching it unless the survey already did. */
export interface NoteReader {
  read(note: SurveyedNote): Promise<NotePage>;
}

/** Tells, for each headline, whether it looks like one of a crime. */
export type CrimeSpotter = (headlines: string[]) => Promise<boolean[]>;
