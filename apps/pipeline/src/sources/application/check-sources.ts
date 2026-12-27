import type { CrimeSpotter, FeedSurveyors, NoteReader } from "../domain/ports.ts";
import type { Feed, Source } from "../domain/source.ts";
import {
  type CheckName,
  type CheckScope,
  type CheckStatus,
  type FeedCheckSettings,
  type FeedReport,
  type FeedSurvey,
  type Finding,
  judgeAnswer,
  judgeContent,
  judgeSections,
  judgeVolume,
  keepsSection,
  lastWeeks,
  monthsBetween,
  type Period,
  type ReadNote,
  type SourceCheckSettings,
  type SurveyedNote,
  worst,
} from "../domain/source-check.ts";

/** The last week and the four it is compared with. */
const RECENT_WEEKS = 5;

export type SourceCheckDependencies = {
  surveyors: FeedSurveyors;
  notes: NoteReader;
  looksLikeCrime: CrimeSpotter;
  settings: SourceCheckSettings;
  now?: () => Date;
};

export type SourceCheckRequest = {
  /** Also checks the feeds that reach the history, every month from this ISO 8601 time on. */
  historySince?: string;
  /** Hears each feed's report as soon as it is ready. */
  onReport?: (report: FeedReport) => void;
};

function survey(surveyors: FeedSurveyors, feed: Feed, periods: Period[], options: { notesPerPeriod: number; isKept: (note: SurveyedNote) => boolean }): Promise<FeedSurvey> {
  switch (feed.kind) {
    case "rss":
      return surveyors.rss.survey(feed, periods, options);
    case "sitemap":
      return surveyors.sitemap.survey(feed, periods, options);
    case "lt10-id-walk":
      return surveyors["lt10-id-walk"].survey(feed, periods, options);
  }
}

/** The URL's last part as words, for a feed that gives no titles: `/policiales/robo-en-barrio-sur-n123.html`. */
function slugWords(url: string): string {
  const slug = new URL(url).pathname.split("/").filter(Boolean).at(-1) ?? "";
  return slug.replace(/[-_]+/g, " ");
}

/** `count` of them, evenly spread. */
const spread = <T>(items: T[], count: number) =>
  items.length <= count ? items : Array.from({ length: count }, (_, i) => items[Math.floor(((i + 0.5) * items.length) / count)]!);

/** An error's message with its causes', since `fetch` only says "fetch failed". */
function reasonOf(error: unknown): string {
  const messages: string[] = [];
  for (let cause = error; cause instanceof Error; cause = cause.cause) messages.push(cause.message);
  return messages.join(": ") || String(error);
}

/**
 * Measures whether every feed still gives what it should, without storing anything nor calling a model. A feed that
 * fails is reported as such and does not stop the others. Sources are checked at once and the feeds of each one in
 * turn, as they share a site.
 */
export const checkSources =
  ({ surveyors, notes, looksLikeCrime, settings, now = () => new Date() }: SourceCheckDependencies) =>
  async (sources: Source[], { historySince, onReport }: SourceCheckRequest = {}): Promise<FeedReport[]> => {
    const today = now();

    async function checkScope(feed: Feed, scope: CheckScope, periods: Period[], own: FeedCheckSettings, add: (check: CheckName, verdicts: { status: CheckStatus; message: string }[]) => void) {
      const sections = feed.kind === "rss" ? undefined : feed.sections;
      const isKept = ({ section }: SurveyedNote) => !sections || keepsSection(sections, section);
      const found = await survey(surveyors, feed, periods, { notesPerPeriod: scope === "recent" ? own.notesPerWeek : own.notesPerMonth, isKept });
      if (scope === "recent") {
        const answer = judgeAnswer(found, today, own);
        add("answers", [answer]);
        if (!found.newest) return;
      }
      add("volume", judgeVolume(feed, found, scope, isKept, own));

      if (sections) {
        const all = found.periods.flatMap((p) => p.notes);
        const answers = await looksLikeCrime(all.map(({ title, url }) => title ?? slugWords(url)));
        const crimes = new Set(all.filter((_, i) => answers[i]));
        add("sections", judgeSections(sections, found, scope, (note) => crimes.has(note), own));
      }

      const kept = found.periods.map(({ period, notes: listed }) => listed.filter(isKept).map((note) => ({ period, note })));
      const sample = scope === "recent" ? spread(kept.flat(), own.recentPages) : kept.flatMap((month) => spread(month, own.pagesPerMonth));
      const read: ReadNote[] = [];
      for (const one of sample) read.push({ ...one, page: await notes.read(one.note) });
      add("content", judgeContent(read, scope, own));
    }

    async function checkFeed(source: Source, feed: Feed): Promise<FeedReport> {
      const own: FeedCheckSettings = { ...settings, ...settings.feeds[feed.url] };
      const findings: Finding[] = [];
      const run = async (scope: CheckScope, periods: Period[]) => {
        try {
          await checkScope(feed, scope, periods, own, (check, verdicts) => findings.push(...verdicts.map((verdict) => ({ check, scope, ...verdict }))));
        } catch (error) {
          findings.push({ check: "answers", scope, status: "failure", message: reasonOf(error) });
        }
      };
      await run("recent", lastWeeks(today, RECENT_WEEKS));
      if (historySince && feed.historical) {
        const since = feed.kind !== "lt10-id-walk" && feed.since && feed.since > historySince ? feed.since : historySince;
        await run("history", monthsBetween(since, today));
      }
      const report = { source: source.slug, url: feed.url, status: worst(findings.map(({ status }) => status)), findings };
      onReport?.(report);
      return report;
    }

    const reports = await Promise.all(
      sources.map(async (source) => {
        const ofSource: FeedReport[] = [];
        for (const feed of source.feeds) ofSource.push(await checkFeed(source, feed));
        return ofSource;
      }),
    );
    return reports.flat();
  };
