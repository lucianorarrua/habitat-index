import type { Pipeline } from "../src/composition.ts";
import type { Source } from "../src/sources/index.ts";

const BASE = "https://www.airedesantafe.com.ar/policiales";

/**
 * Helpers that drive the pipeline as the jobs would: `publish` stores a Publication from Aire whose body
 * is `body`, published at noon in Santa Fe on `day`; `settle` runs the stages after storing (assessment,
 * geocoding and deduplication) and returns every extracted Incident.
 */
export function scenario(pipeline: Pipeline) {
  return {
    async publish(slug: string, body: string, day = "2026-12-01") {
      const url = `${BASE}/${slug}`;
      await pipeline.storePublication({
        url,
        sourceSlug: "aire",
        title: slug,
        publishedAt: `${day}T15:00:00.000Z`,
        content: `<article><h1>${slug}</h1><p>${body}</p></article>`,
      });
      return url;
    },
    async settle(urls: string[]) {
      await pipeline.assessPublications(urls);
      await pipeline.geocodeIncidents();
      await pipeline.deduplicateIncidents();
      return pipeline.extractedIncidents();
    },
  };
}

/** The Source every scenario publishes from. */
export const AIRE: Source = { slug: "aire", name: "Aire de Santa Fe", type: "portal", feeds: [] };
