import { isWebUrl } from "@habitat/shared";

/**
 * An item emitted by a Source (Publicación), stored raw as it was fetched, whether it reports a crime
 * or not. Its key is its normalized canonical URL.
 */
export type Publication = {
  url: string;
  sourceSlug: string;
  title: string | null;
  publishedAt: string | null;
  content: string;
  fetchedAt: string;
};

/**
 * A Publication a feed reported and that still has to be stored; `content` is set when the page was already
 * fetched, and `historical` when the feed reaches the history, so one with no date may be from any time.
 */
export type PublicationLead = {
  url: string;
  sourceSlug: string;
  title?: string;
  publishedAt?: string;
  content?: string;
  historical?: boolean;
};

export type NewPublication = Omit<Publication, "fetchedAt"> & { discoveredUrl: string; fromHistoricalFeed: boolean };

/** Query parameters that only track where a click came from. */
const TRACKING_PARAMETER = /^(utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i;

/**
 * The form of a URL that identifies a Publication: lowercase host, no default port, no fragment, no
 * tracking parameters and no trailing slash. `URL` already lowercases the scheme and host and drops
 * the default port. Only a web URL (http or https) identifies a Publication: any other throws, as an
 * unparsable one does.
 */
export function normalizeUrl(url: string): string {
  const parsed = new URL(url);
  if (!isWebUrl(url)) throw new TypeError(`A Publication's URL must be http or https: ${url}`);
  parsed.hash = "";
  for (const name of [...parsed.searchParams.keys()]) {
    if (TRACKING_PARAMETER.test(name)) parsed.searchParams.delete(name);
  }
  if (parsed.pathname.length > 1) parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  return parsed.toString();
}

/**
 * The URL a page declares as canonical (`<link rel="canonical">`), resolved against the page's URL, or
 * `undefined` when it declares none or one that is not a web URL (a `javascript:` link, say), so the
 * page's own URL keys it instead.
 */
export function canonicalUrlIn(html: string, pageUrl: string): string | undefined {
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/\brel\s*=\s*["']?canonical["'\s/>]/i.test(tag)) continue;
    const href = /\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(tag);
    const value = href?.[1] ?? href?.[2] ?? href?.[3];
    if (!value) continue;
    try {
      const canonical = new URL(value.trim(), pageUrl).toString();
      return isWebUrl(canonical) ? canonical : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const DECLARED_DATES = [
  /"datePublished"\s*:\s*"([^"]+)"/g,
  /<meta\b(?=[^>]*\bproperty\s*=\s*["']article:published_time["']|[^>]*\bname\s*=\s*["']article:published_time["'])[^>]*\bcontent\s*=\s*["']([^"']+)["']/gi,
];

const ISO_DATE = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?) ?(Z|[+-]\d{2}:?\d{2})?)?$/i;
/** Santa Fe's offset: Argentina has no daylight saving. */
const SANTA_FE_OFFSET = "-03:00";

const santaFeDay = (time: number) => new Date(time - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * Reads a declared date, only when it is ISO 8601 (a space may stand for the `T`): in any other form day and
 * month are ambiguous, and `Date` would read it in the machine's time zone. A time with no offset is Santa
 * Fe's, and a bare day is noon there, so it stays that day.
 */
function declaredDate(value: string): { time: number; hasTime: boolean } | undefined {
  const [, day, clock, offset = SANTA_FE_OFFSET] = ISO_DATE.exec(value.trim()) ?? [];
  if (!day) return undefined;
  const time = Date.parse(`${day}T${clock ?? "12:00"}${offset.toUpperCase().replace(/^([+-]\d{2})(\d{2})$/, "$1:$2")}`);
  // `Date` rolls a day that does not exist over to the next month.
  const exists = !Number.isNaN(time) && new Date(`${day}T00:00:00Z`).toISOString().startsWith(day);
  return exists ? { time, hasTime: clock !== undefined } : undefined;
}

/**
 * When a page says it was published (JSON-LD's `datePublished`, or the `article:published_time` meta tag);
 * `undefined` when it does not say. The first declaration of each kind is the note's own, and later ones may
 * be of related notes: when the note declares only its day, another one gives its time only if it falls on
 * that day. A history sitemap lists notes with only their last change, so the page is what dates an old
 * Publication.
 */
export function publishedAtIn(html: string): string | undefined {
  const declared = DECLARED_DATES.map((pattern) => [...html.matchAll(pattern)].map((match) => declaredDate(match[1]!)));
  const own = declared.map(([first]) => first).find((date) => date !== undefined);
  if (!own) return undefined;
  const timed = own.hasTime ? own : declared.flat().find((date) => date?.hasTime && santaFeDay(date.time) === santaFeDay(own.time));
  return new Date((timed ?? own).time).toISOString();
}
