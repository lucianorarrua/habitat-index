import type { PageFetcher, PublicationRepository } from "../domain/ports.ts";
import { canonicalUrlIn, normalizeUrl, publishedAtIn, type PublicationLead } from "../domain/publication.ts";

export type StoredPublication = { stored: boolean; url: string; publishedAt: string | null };

/**
 * Stores a Publication raw, keyed by its normalized canonical URL: the one its page declares, or the
 * one it was fetched from. Idempotent: a Publication already stored, under its key or under the URL a
 * feed listed it with, is neither fetched nor stored again. It is dated by its feed or, when the feed gives
 * no publication date, by its own page. Returns the Publication's key and, once stored, its date.
 */
export const storePublication =
  (repo: PublicationRepository, fetcher: PageFetcher) =>
  async ({ url, sourceSlug, title, publishedAt, content }: PublicationLead): Promise<StoredPublication> => {
    const discoveredUrl = normalizeUrl(url);
    if (await repo.isKnown(discoveredUrl)) return { stored: false, url: discoveredUrl, publishedAt: null };
    const page = content === undefined ? await fetcher.fetch(url) : { url, content };
    const key = normalizeUrl(canonicalUrlIn(page.content, page.url) ?? page.url);
    const date = publishedAt ?? publishedAtIn(page.content) ?? null;
    const stored = await repo.save({
      url: key,
      discoveredUrl,
      sourceSlug,
      title: title ?? null,
      publishedAt: date,
      content: page.content,
    });
    return { stored, url: key, publishedAt: date };
  };

export const listPublications = (repo: PublicationRepository) => () => repo.list();
