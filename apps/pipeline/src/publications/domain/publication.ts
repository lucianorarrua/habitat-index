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
