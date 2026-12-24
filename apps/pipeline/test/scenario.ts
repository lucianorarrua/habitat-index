import { cellToBoundary } from "h3-js";
import type { Pipeline } from "../src/composition.ts";
import type { Source } from "../src/sources/index.ts";
import type { Census } from "../src/urban-areas/index.ts";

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

/** A made-up census of one tract, larger than Gran Santa Fe and full of dwellings: none of its Cells is non-residential. */
export const LIVED_IN_EVERYWHERE: Census = {
  source: { name: "Census", attribution: "Whoever made it", version: "1.3.1", sha256: "a".repeat(64) },
  tracts: [
    {
      code: "everywhere",
      dwellings: 10_000_000,
      geometry: { type: "MultiPolygon", coordinates: [[[[-61.2, -32], [-60.2, -32], [-60.2, -31.2], [-61.2, -31.2], [-61.2, -32]]]] },
    },
  ],
};

/** A census with one tract per Cell, of its same shape, where people live in those Cells only. */
export const livedInOnly = (...cells: string[]): Census => ({
  ...LIVED_IN_EVERYWHERE,
  tracts: cells.map((h3) => ({ code: h3, dwellings: 1000, geometry: { type: "MultiPolygon", coordinates: [[cellToBoundary(h3, true)]] } })),
});
