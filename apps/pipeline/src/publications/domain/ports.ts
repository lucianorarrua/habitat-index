import type { NewPublication, Publication } from "./publication.ts";

export interface PublicationRepository {
  /** Whether a Publication is stored under this normalized URL, as its key or as the URL it was discovered under. */
  isKnown(url: string): Promise<boolean>;
  /** Stores the Publication unless one with its URL already exists; says whether it stored it. */
  save(publication: NewPublication): Promise<boolean>;
  list(): Promise<Publication[]>;
}

/** Downloads a Publication's page. */
export interface PageFetcher {
  fetch(url: string): Promise<{ url: string; content: string }>;
}
