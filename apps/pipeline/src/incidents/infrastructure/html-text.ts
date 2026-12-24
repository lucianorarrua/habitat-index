const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  // LT10 writes its accents as entities; the keyword filter and the geocoders need the letters.
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", uuml: "ü", ntilde: "ñ",
  iexcl: "¡", iquest: "¿", laquo: "«", raquo: "»", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’",
  ndash: "–", mdash: "—", hellip: "…", bull: "•", deg: "°", ordm: "º", ordf: "ª", acute: "´",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1] === "x" || entity[1] === "X" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isNaN(code) ? match : String.fromCodePoint(code);
    }
    const character = ENTITIES[entity.toLowerCase()];
    // `&Aacute;` is the capital of `&aacute;`.
    return (/^[A-Z][a-z]/.test(entity) ? character?.toUpperCase() : character) ?? match;
  });
}

const stripTags = (html: string) =>
  decodeEntities(html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""))
    .replace(/[ \t\u00a0]+/g, " ")
    .trim();

const paragraphsOf = (html: string) =>
  [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(([, inner]) => stripTags(inner ?? "")).filter((paragraph) => paragraph.length > 0);

const HEADING = /<h[12]\b/i;

/** The page's outermost `<article>`s, each without the ones nested in it, and the page without any. */
function splitArticles(html: string): { articles: string[]; rest: string } {
  const articles: string[] = [];
  let rest = "";
  let own = "";
  let depth = 0;
  let from = 0;
  for (const tag of html.matchAll(/<(\/?)article\b[^>]*>/gi)) {
    const before = html.slice(from, tag.index);
    if (depth === 0) rest += before;
    else if (depth === 1) own += before;
    from = tag.index + tag[0].length;
    if (!tag[1]) depth++;
    else if (depth > 0 && --depth === 0) {
      articles.push(own);
      own = "";
    }
  }
  return { articles: own ? [...articles, own] : articles, rest: rest + (depth === 0 ? html.slice(from) : "") };
}

/**
 * A news page's readable text: its headline and the paragraphs of its note, the same shape as the golden
 * set's texts. An `<article>` may hold the note or only tease another one, so the note is the one with the
 * page's `<h1>`. LT10 has none: it writes the note straight into `<main>`, under its own heading and among
 * teasers. Any other page gives its first `<article>` with a paragraph or, without one, all its paragraphs.
 * Scripts and styles are dropped.
 */
export function articleText(html: string, title: string | null): string {
  const clean = html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, "");
  const headline = title ?? (/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(clean)?.[1] ?? "");
  const { articles } = splitArticles(clean);
  const main = splitArticles(/<main\b[\s\S]*?<\/main>/i.exec(clean)?.[0] ?? "").rest;
  const candidates = [...articles.filter((article) => /<h1\b/i.test(article)), ...(HEADING.test(main) ? [main] : []), ...articles, clean];
  const paragraphs = candidates.map(paragraphsOf).find((found) => found.length > 0) ?? [];
  return [stripTags(headline), ...paragraphs].filter(Boolean).join("\n\n");
}
