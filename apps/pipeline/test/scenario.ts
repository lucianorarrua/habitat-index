import type { CrimeType } from "@habitat/shared";
import { cellToBoundary, cellToLatLng } from "h3-js";
import type { Pipeline } from "../src/composition.ts";
import type { LocationPrecision } from "../src/incidents/index.ts";
import type { Source } from "../src/sources/index.ts";
import type { Census } from "../src/urban-areas/index.ts";
import type { FakeGeocoder } from "./fake-geocoder.ts";
import type { FakeLlm } from "./fake-llm.ts";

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

/** An Incident as a test about a Layer needs it: where it happened, and what it weighs. */
export type Given = {
  /** The Cell it happened in, at its center, or its exact point as [longitude, latitude]. */
  at: string | [longitude: number, latitude: number];
  type?: CrimeType;
  /** The day it happened; `today` when not said. */
  on?: string;
  /** The precision the geocoder reaches. */
  precision?: LocationPrecision;
  /** The precision its note gives; the same when not said. */
  notePrecision?: LocationPrecision;
  ruledOut?: boolean;
  unconfirmedCause?: boolean;
};

/** Stores Incidents, those of each day in one Publication, and takes them through every stage. */
export function givenIncidents(pipeline: Pipeline, { llm, georef, today }: { llm: FakeLlm; georef: FakeGeocoder; today: string }) {
  const { publish, settle } = scenario(pipeline);
  let notes = 0;
  return async (incidents: Given[]) => {
    const urls: string[] = [];
    for (const day of new Set(incidents.map(({ on = today }) => on))) {
      const key = `nota-${++notes}-fin`;
      llm.script(key, {
        incidents: incidents
          .filter(({ on = today }) => on === day)
          .map(({ at, type = "robo", precision = "address", notePrecision = precision, ruledOut = false, unconfirmedCause = false }, i) => {
            const locationText = `${key} lugar ${i}`;
            georef.knows(locationText, typeof at === "string" ? centerOf(at) : at, precision);
            return { crimeType: type, title: locationText, locationText, locationPrecision: notePrecision, ruledOut, unconfirmedCause };
          }),
      });
      urls.push(await publish(key, key, day));
    }
    return settle(urls);
  };
}

const centerOf = (cell: string): [longitude: number, latitude: number] => {
  const [latitude, longitude] = cellToLatLng(cell);
  return [longitude, latitude];
};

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
