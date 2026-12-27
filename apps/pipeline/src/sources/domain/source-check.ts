import { type Feed, NO_SECTION } from "./source.ts";

/** A stretch of time a check looks at, a week or a month: from `from` up to, not including, `to` (ISO 8601). */
export type Period = { label: string; from: string; to: string };

/** A note as the site lists it, whether its feed keeps it or not. */
export type SurveyedNote = {
  url: string;
  /** When the feed dates it: its publication or, in a sitemap that only says that, its last change. */
  date?: string;
  /** `NO_SECTION` when the site publishes it under none; `undefined` when its section cannot be read. */
  section?: string;
  title?: string;
  /** Only when the feed gives the publication date itself. */
  publishedAt?: string;
  /** Set when surveying the feed already fetched the page. */
  content?: string;
};

export type PeriodSurvey = {
  period: Period;
  notes: SurveyedNote[];
  /** How many notes the site published in the period: `notes.length`, or an estimate when `notes` is a sample. */
  total: number;
};

/** What a feed holds in each of the periods asked. */
export type FeedSurvey = {
  /** Whether `notes` is a sample of each period, rather than all it published. */
  isSample: boolean;
  /** How many notes it lists, and how many of them have no date that can be read, so are in no period. */
  listed: number;
  undated: number;
  /** The dates of the oldest and newest notes seen, in or out of the periods; `undefined` when it lists none. */
  oldest?: string;
  newest?: string;
  periods: PeriodSurvey[];
};

/** The feed answered something its reader does not understand: the site changed its format. */
export class FeedUnreadable extends Error {}

/** What a check found, from fine to a feed that gives nothing. */
export type CheckStatus = "ok" | "warning" | "failure";
export type CheckName = "answers" | "volume" | "sections" | "content";
/** `recent` looks at the last weeks, and `history` at every month since the historical load starts. */
export type CheckScope = "recent" | "history";
export type Finding = { check: CheckName; scope: CheckScope; status: CheckStatus; message: string };
export type FeedReport = { source: string; url: string; status: CheckStatus; findings: Finding[] };

/** When a section exists, for a site that renamed its own: outside of it, not seeing the section is expected. */
export type SectionLife = { since?: string; until?: string };

export type FeedCheckSettings = {
  /** The newest note may be this old before the feed counts as dead. */
  maxAgeDays: number;
  /** Below this share of its usual volume, a week or a month is a sharp drop. */
  minShareOfUsual: number;
  /** A feed that usually gives fewer notes than this in a period is only checked for giving none. */
  minUsualToCompare: number;
  /** A section not kept is reported when at least this many of its headlines, and this share of them, look like crimes. */
  minCrimeNotes: number;
  minCrimeShare: number;
  /** The same share for the notes published under no section, which mix every subject. */
  minCrimeShareWithoutSection: number;
  /** A kept section is missing when this many of its notes were to be expected and none came. */
  minExpectedNotes: number;
  /** Pages read per feed for the content check: of the last weeks together, and of each month of history. */
  recentPages: number;
  pagesPerMonth: number;
  /** Notes sampled per week and per month in a feed that cannot list them all. */
  notesPerWeek: number;
  notesPerMonth: number;
  /** A body outside these lengths was not read whole, or is more than the note. */
  bodyChars: { min: number; max: number };
  /** From this share of the pages read on, and at least two of them, a defect is of the site and not of one note. */
  maxDefectShare: number;
  /** Sections a person already decided not to keep though they hold crimes, each with the reason. */
  reviewedSections: Record<string, string>;
  sectionLives: Record<string, SectionLife>;
  /** Kept sections with so few notes that a sample of the last weeks may well miss them: only the history says if they are gone. */
  rareSections: string[];
};

/** The settings of every feed, and what changes for the feeds, by URL, that need something else. */
export type SourceCheckSettings = FeedCheckSettings & { feeds: Record<string, Partial<FeedCheckSettings>> };

const DAY_MS = 24 * 60 * 60 * 1000;
const daysIn = ({ from, to }: Period) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

/** The last `count` weeks up to `now`, oldest first. */
export function lastWeeks(now: Date, count: number): Period[] {
  return Array.from({ length: count }, (_, i) => {
    const to = now.getTime() - (count - 1 - i) * 7 * DAY_MS;
    const from = new Date(to - 7 * DAY_MS).toISOString();
    return { label: `week of ${from.slice(0, 10)}`, from, to: new Date(to).toISOString() };
  });
}

/** Every month from `since` up to `now`, in Santa Fe's time (UTC-3); the first and the last may be partial. */
export function monthsBetween(since: string, now: Date): Period[] {
  const months: Period[] = [];
  for (let from = since; Date.parse(from) < now.getTime(); ) {
    const local = new Date(Date.parse(from) - 3 * 60 * 60 * 1000);
    const next = Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1, 3);
    const to = new Date(Math.min(next, now.getTime())).toISOString();
    months.push({ label: local.toISOString().slice(0, 7), from, to });
    from = to;
  }
  return months;
}

/** Splits the notes a feed lists whole into the periods asked; one it lists twice, as Aire's sitemaps do, counts once. */
export function surveyOf(listed: SurveyedNote[], periods: Period[]): FeedSurvey {
  const notes = [...new Map(listed.map((note) => [note.url, note])).values()];
  const dated = notes.filter((note) => note.date !== undefined);
  if (notes.length > 0 && dated.length === 0) throw new FeedUnreadable(`none of its ${notes.length} notes has a date that can be read`);
  const dates = dated.map(({ date }) => date!).sort();
  return {
    isSample: false,
    listed: notes.length,
    undated: notes.length - dated.length,
    oldest: dates[0],
    newest: dates.at(-1),
    periods: periods.map((period) => {
      const inside = dated.filter(({ date }) => date! >= period.from && date! < period.to);
      return { period, notes: inside, total: inside.length };
    }),
  };
}

export const worst = (statuses: CheckStatus[]): CheckStatus =>
  statuses.includes("failure") ? "failure" : statuses.includes("warning") ? "warning" : "ok";

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
}

/** What a check says of one thing it looked at. */
export type Verdict = { status: CheckStatus; message: string };
const ok = (message: string): Verdict => ({ status: "ok", message });
const warning = (message: string): Verdict => ({ status: "warning", message });
const failure = (message: string): Verdict => ({ status: "failure", message });

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const percent = (share: number) => `${Math.round(share * 100)}%`;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** The feed gives notes, dated and recent ones. */
export function judgeAnswer(survey: FeedSurvey, now: Date, { maxAgeDays, maxDefectShare }: FeedCheckSettings): Verdict[] {
  if (!survey.newest) return [failure("it answers, but lists no notes")];
  const undated = survey.undated / survey.listed >= maxDefectShare ? [warning(`${survey.undated} of its ${survey.listed} notes have no date that can be read`)] : [];
  const days = (now.getTime() - Date.parse(survey.newest)) / DAY_MS;
  const message = `newest note of ${survey.newest.slice(0, 16)}Z`;
  return [...undated, days > maxAgeDays ? failure(`${message}, over ${maxAgeDays} days old`) : ok(message)];
}

const keptIn = ({ notes }: PeriodSurvey, isKept: (note: SurveyedNote) => boolean) => notes.filter(isKept).length;

/**
 * Compares how many notes each period gave with the usual one: the last week with the weeks before it, or every month
 * with the median month. A week with none is reported wherever it falls. The usual week is the mean or the median,
 * whichever is higher, so that a fall already a few weeks old still shows. Counts are of the notes kept or, in a sampled feed, of all the site published, since the few
 * notes kept in a sample vary too much by chance. A feed that only lists its latest notes has no weeks to compare.
 */
export function judgeVolume(feed: Feed, survey: FeedSurvey, scope: CheckScope, isKept: (note: SurveyedNote) => boolean, settings: FeedCheckSettings): Verdict[] {
  const covered = survey.periods.filter(({ period }) => feed.historical || (survey.oldest !== undefined && survey.oldest <= period.from));
  if (covered.length === 0) {
    const kept = sum(survey.periods.map((p) => keptIn(p, isKept)));
    const days = survey.oldest && survey.newest ? (Date.parse(survey.newest) - Date.parse(survey.oldest)) / DAY_MS : 0;
    const message = `${kept} notes kept in the ${days.toFixed(1)} days it covers`;
    return [kept === 0 ? warning(message) : ok(`${message}; it reaches no whole week to compare`)];
  }
  const counts = covered.map((p) => ({ label: p.period.label, days: daysIn(p.period), count: survey.isSample ? p.total : keptIn(p, isKept) }));
  const rate = ({ count, days }: (typeof counts)[number]) => count / days;
  const last = counts.at(-1)!;
  const reference = scope === "recent" ? counts.slice(0, -1) : counts;
  const rates = reference.map(rate);
  const usualRate = scope === "recent" ? Math.max(median(rates), sum(rates) / Math.max(1, rates.length)) : median(rates);
  const what = survey.isSample ? "published (about)" : "kept";
  if (counts.every(({ count }) => count === 0)) return [warning(`no notes ${what} since ${covered[0]!.period.from.slice(0, 10)}`)];
  const verdicts = counts.flatMap((period) => {
    const usual = Math.round(usualRate * period.days);
    const against = reference.length > 0 ? `, when ${usual} are usual` : "";
    // A month that has just begun has none to be expected yet.
    if (period.count === 0 && usual === 0) return [];
    if (period.count === 0) return [warning(`${period.label}: no notes ${what}${against}`)];
    if (scope === "recent" && period !== last) return [];
    const isDrop = usual >= settings.minUsualToCompare && rate(period) < settings.minShareOfUsual * usualRate;
    return isDrop ? [warning(`${period.label}: only ${period.count} notes ${what}${against}`)] : [];
  });
  if (survey.isSample) {
    const asked = scope === "recent" ? settings.notesPerWeek : settings.notesPerMonth;
    for (const p of covered) {
      // A short sample, of a period that is just starting, may well have none.
      if (p.notes.length >= asked / 2 && keptIn(p, isKept) === 0) verdicts.push(warning(`${p.period.label}: none of the ${p.notes.length} notes sampled is of a section we keep`));
    }
  }
  return [...verdicts, ok(`notes ${what}: ${counts.map(({ label, count }) => `${label.replace("week of ", "")} ${count}`).join(", ")}`)];
}

/** How many notes a section has, and how many of their headlines the free filter takes for a crime. */
type SectionTally = { section: string; kept: boolean; notes: number; crimes: number; examples: string[] };

const nameOf = (section: string) => (section === NO_SECTION ? "(no section)" : `"${section}"`);

/** Whether some part of the period falls within the section's life. */
const isAliveIn = ({ since, until }: SectionLife, { from, to }: Period) => (!since || to > since) && (!until || from < until);

/** The runs of consecutive periods in which a kept section should have shown up, given how often it does in the others, and did not. */
function missingRuns(section: string, periods: PeriodSurvey[], minExpectedNotes: number): string[] {
  const seenIn = ({ notes }: PeriodSurvey) => notes.filter((note) => note.section === section).length;
  const runs: PeriodSurvey[][] = [];
  periods.forEach((period, i) => {
    if (seenIn(period) > 0) return;
    if (i > 0 && seenIn(periods[i - 1]!) === 0) runs.at(-1)!.push(period);
    else runs.push([period]);
  });
  return runs.flatMap((run) => {
    const others = periods.filter((period) => !run.includes(period));
    const share = sum(others.map(seenIn)) / Math.max(1, sum(others.map(({ notes }) => notes.length)));
    if (share * sum(run.map(({ notes }) => notes.length)) < minExpectedNotes) return [];
    const [first, last] = [run[0]!.period.label, run.at(-1)!.period.label];
    return [first === last ? first : `${first} to ${last}`];
  });
}

/**
 * Compares the sections the site publishes with the ones the feed keeps. It reports a kept section that is not there
 * (any more), and one not kept whose headlines look like crimes: together, how a site renaming its sections looks. When
 * no note's section can be read the site changed its pages, which is a failure.
 */
export function judgeSections(sections: string[], survey: FeedSurvey, scope: CheckScope, isCrime: (note: SurveyedNote) => boolean, settings: FeedCheckSettings): Verdict[] {
  const notes = survey.periods.flatMap((p) => p.notes);
  if (notes.length === 0) return [warning("no notes to read the sections of")];
  const unreadable = notes.filter(({ section }) => section === undefined);
  if (unreadable.length === notes.length) return [failure(`the section of none of its ${notes.length} notes can be read, such as ${notes[0]!.url}`)];
  const verdicts: Verdict[] = [];
  if (unreadable.length / notes.length >= settings.maxDefectShare) {
    verdicts.push(warning(`the section of ${unreadable.length} of ${notes.length} notes cannot be read, such as ${unreadable[0]!.url}`));
  }

  for (const section of sections) {
    const alive = survey.periods.filter(({ period }) => isAliveIn(settings.sectionLives[section] ?? {}, period));
    if (alive.length === 0 || section === NO_SECTION || (scope === "recent" && settings.rareSections.includes(section))) continue;
    const among = sum(alive.map((p) => p.notes.length));
    if (!alive.some((p) => p.notes.some((note) => note.section === section))) verdicts.push(warning(`the section ${nameOf(section)}, which we keep, is in none of ${among} notes`));
    else for (const run of missingRuns(section, alive, settings.minExpectedNotes)) verdicts.push(warning(`the section ${nameOf(section)}, which we keep, has no notes in ${run}`));
  }

  const tallies = tallySections(sections, notes, isCrime);
  for (const { section, kept, notes: count, crimes, examples } of tallies) {
    const minShare = section === NO_SECTION ? settings.minCrimeShareWithoutSection : settings.minCrimeShare;
    if (kept || section in settings.reviewedSections || crimes < settings.minCrimeNotes || crimes / count < minShare) continue;
    verdicts.push(warning(`the section ${nameOf(section)}, which we do not keep, looks like it holds crimes: ${crimes} of ${count} headlines (${percent(crimes / count)}), such as ${examples.join(" ")}`));
  }

  const listed = tallies.filter(({ kept, crimes }) => kept || crimes > 0).slice(0, 12);
  verdicts.push(ok(`headlines that look like crimes, * kept: ${listed.map(({ section, kept, notes: count, crimes }) => `${kept ? "*" : ""}${section || "(no section)"} ${crimes}/${count}`).join(", ") || "none"}`));
  return verdicts;
}

/** The notes and crimes of every section seen, the ones with most crimes first. */
function tallySections(sections: string[], notes: SurveyedNote[], isCrime: (note: SurveyedNote) => boolean): SectionTally[] {
  const tallies = new Map<string, SectionTally>();
  for (const note of notes) {
    if (note.section === undefined) continue;
    const tally = tallies.get(note.section) ?? { section: note.section, kept: sections.includes(note.section), notes: 0, crimes: 0, examples: [] };
    tally.notes++;
    if (isCrime(note)) {
      tally.crimes++;
      if (tally.examples.length < 2) tally.examples.push(note.url);
    }
    tallies.set(note.section, tally);
  }
  return [...tallies.values()].sort((a, b) => b.crimes - a.crimes || b.notes - a.notes);
}

/** What the pipeline would read from a note's page; `error` when the page could not be fetched. */
export type NotePage = { headline: string; body: string; publishedAt?: string; error?: string };
export type ReadNote = { period: Period; note: SurveyedNote; page: NotePage };

/** What is wrong with a note as the pipeline would store and read it. */
function defectsOf({ note, page }: ReadNote, { bodyChars }: FeedCheckSettings): string[] {
  if (page.error) return ["whose page cannot be fetched"];
  const title = note.title ?? page.headline;
  const isCut = /(\u2026|\.\.\.)$/.test(title) || (title.length < page.headline.length && page.headline.startsWith(title));
  return [
    ...((note.publishedAt ?? page.publishedAt) ? [] : ["with no publication date"]),
    ...(title ? (isCut ? ["with the title cut short"] : []) : ["with no title"]),
    ...(page.body.length === 0 ? ["with an empty body"] : page.body.length < bodyChars.min ? [`with a body under ${bodyChars.min} characters`] : []),
    ...(page.body.length > bodyChars.max ? [`with a body over ${bodyChars.max} characters`] : []),
  ];
}

/**
 * Whether the pages of a sample of the notes kept give a date, a whole title and a body. One note may lack them, as a
 * video does, so a defect is reported when a good part of a group of pages shares it: a month of the history, whose site
 * may have been another, or all of the recent ones.
 */
export function judgeContent(read: ReadNote[], scope: CheckScope, settings: FeedCheckSettings): Verdict[] {
  if (read.length === 0) return [warning("no notes kept to read the pages of")];
  const groups = groupBy(read, ({ period }) => (scope === "recent" ? "the last weeks" : period.label));
  const byDefect = new Map<string, { groups: string[]; example: string }>();
  for (const [label, group] of groups) {
    const counts = groupBy(group.flatMap((one) => defectsOf(one, settings).map((defect) => ({ defect, url: one.note.url }))), ({ defect }) => defect);
    for (const [defect, cases] of counts) {
      if (cases.length < Math.min(2, group.length) || cases.length / group.length < settings.maxDefectShare) continue;
      const entry = byDefect.get(defect) ?? { groups: [], example: cases[0]!.url };
      entry.groups.push(`${label} (${cases.length} of ${group.length})`);
      byDefect.set(defect, entry);
    }
  }
  const verdicts = [...byDefect].map(([defect, { groups: where, example }]) => warning(`notes ${defect}: ${where.join(", ")}, such as ${example}`));
  return [...verdicts, ok(`${read.length} pages read, body of ${Math.round(median(read.map(({ page }) => page.body.length)))} characters in the middle one`)];
}
