import type { NewPublication, Publication } from "./publication.ts";

export interface PublicationRepository {
  /** Whether a Publication is stored under this normalized URL, as its key or as the URL it was discovered under. */
  isKnown(url: string): Promise<boolean>;
  /** Stores the Publication unless one with its URL already exists; says whether it stored it. */
  save(publication: NewPublication): Promise<boolean>;
  /**
   * Another feed reported the Publication stored under this normalized URL. When nothing dated it yet, it takes
   * the date this sighting gives, if any, and stops counting as historical if the feed is a daily one. A date
   * already stored never changes, and no sighting makes a Publication historical. Atomic.
   */
  sightAgain(url: string, sighting: { publishedAt: string | null; fromHistoricalFeed: boolean }): Promise<void>;
  list(): Promise<Publication[]>;
}

/** Downloads a Publication's page. */
export interface PageFetcher {
  fetch(url: string): Promise<{ url: string; content: string }>;
}
