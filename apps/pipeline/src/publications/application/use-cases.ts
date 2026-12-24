import type { PageFetcher, PublicationRepository } from "../domain/ports.ts";
import { canonicalUrlIn, normalizeUrl, publishedAtIn, type PublicationLead } from "../domain/publication.ts";

export type StoredPublication = { stored: boolean; url: string };

/**
 * Stores a Publication raw, keyed by its normalized canonical URL: the one its page declares, or the
 * one it was fetched from. Idempotent: a Publication already stored, under its key or under the URL a
 * feed listed it with, is neither fetched nor stored again. It is dated by its feed or, when the feed gives
 * no publication date, by its own page. Returns the Publication's key.
 */
export const storePublication =
  (repo: PublicationRepository, fetcher: PageFetcher) =>
  async ({ url, sourceSlug, title, publishedAt, content, historical = false }: PublicationLead): Promise<StoredPublication> => {
    const discoveredUrl = normalizeUrl(url);
    if (await repo.isKnown(discoveredUrl)) return { stored: false, url: discoveredUrl };
    const page = content === undefined ? await fetcher.fetch(url) : { url, content };
    const key = normalizeUrl(canonicalUrlIn(page.content, page.url) ?? page.url);
    const stored = await repo.save({
      url: key,
      discoveredUrl,
      sourceSlug,
      title: title ?? null,
      publishedAt: publishedAt ?? publishedAtIn(page.content) ?? null,
      content: page.content,
      fromHistoricalFeed: historical,
    });
    return { stored, url: key };
  };

export const listPublications = (repo: PublicationRepository) => () => repo.list();
