import type { SourceCheckSettings } from "../domain/source-check.ts";

/**
 * What `check-sources` takes for normal. The volume thresholds (`minShareOfUsual`, `minUsualToCompare`, `maxAgeDays`)
 * are PROVISIONAL: prudent first values, to be set per Source once a few real weeks have been measured.
 */
export const GRAN_SANTA_FE_CHECK_SETTINGS: SourceCheckSettings = {
  maxAgeDays: 3,
  minShareOfUsual: 0.5,
  minUsualToCompare: 8,
  minCrimeNotes: 3,
  minCrimeShare: 0.4,
  minCrimeShareWithoutSection: 0.1,
  minExpectedNotes: 3,
  recentPages: 5,
  pagesPerMonth: 3,
  notesPerWeek: 25,
  notesPerMonth: 40,
  bodyChars: { min: 200, max: 40_000 },
  maxDefectShare: 0.4,
  reviewedSections: {},
  sectionLives: {},
  rareSections: [],
  feeds: {
    "https://www.airedesantafe.com.ar/sitemap/news-full/sitemap-index.xml": {
      reviewedSections: {
        actualidad: "national crimes: 46 of 2146 crime headlines in 24 months name Santa Fe, and most of those are not local crimes",
        internacionales: "abroad",
        rosario: "another city",
      },
    },
    // Gives 1 or 2 notes a day.
    "https://www.elsantotomesino.com.ar/seccion/policiales/feed/": { maxAgeDays: 7 },
    "https://www.lt10.com.ar/noticia/{id}--x": {
      reviewedSections: { salud: "diseases and deaths, not crimes", internacionales: "abroad" },
      // LT10 renamed its sections in mid-April 2026.
      sectionLives: {
        sucesos: { until: "2026-04-15T03:00:00.000Z" },
        "interes-general": { until: "2026-04-15T03:00:00.000Z" },
        policiales: { since: "2026-04-13T03:00:00.000Z" },
        locales: { since: "2026-04-08T03:00:00.000Z" },
        judiciales: { since: "2026-04-13T03:00:00.000Z" },
      },
      // About one note a day of the 90 LT10 publishes.
      rareSections: ["judiciales"],
    },
  },
};
