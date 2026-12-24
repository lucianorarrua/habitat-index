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

/** A Publication a feed reported and that still has to be stored; `content` is set when the page was already fetched. */
export type PublicationLead = {
  url: string;
  sourceSlug: string;
  title?: string;
  publishedAt?: string;
  content?: string;
};

export type NewPublication = Omit<Publication, "fetchedAt"> & { discoveredUrl: string };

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

/** A declared date as ISO 8601: a time with no offset is Santa Fe's (UTC-3), and a bare day is noon there, so it stays that day. */
function declaredDate(value: string): string | undefined {
  const text = value.trim();
  const zoned = /^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T12:00:00-03:00` : /T[\d:.]+$/.test(text) ? `${text}-03:00` : text;
  const time = Date.parse(zoned);
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

/**
 * When a page says it was published (JSON-LD's `datePublished`, or the `article:published_time` meta tag),
 * preferring a declaration with a time over a bare day; `undefined` when it does not say. A history sitemap
 * lists notes with only their last change, so the page is what dates an old Publication.
 */
export function publishedAtIn(html: string): string | undefined {
  const declared = DECLARED_DATES.flatMap((pattern) => [...html.matchAll(pattern)].map((match) => match[1]!));
  const dates = [...declared.filter((value) => value.includes("T")), ...declared].map(declaredDate);
  return dates.find((date) => date !== undefined);
}
