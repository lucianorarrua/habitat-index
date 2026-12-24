const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1] === "x" || entity[1] === "X" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isNaN(code) ? match : String.fromCodePoint(code);
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

const stripTags = (html: string) =>
  decodeEntities(html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""))
    .replace(/[ \t\u00a0]+/g, " ")
    .trim();

const paragraphsOf = (html: string) =>
  [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(([, inner]) => stripTags(inner ?? "")).filter((paragraph) => paragraph.length > 0);

const ARTICLE = /<article\b[\s\S]*?<\/article>/gi;

const lengthOf = (paragraphs: string[]) => paragraphs.reduce((total, paragraph) => total + paragraph.length, 0);

/**
 * A news page's readable text: its headline and the paragraphs of its note, the same shape as the golden
 * set's texts. An `<article>` may hold the note or only tease another one (LT10 writes its notes straight
 * into `<main>`, with teasers before and after), so the note is whichever has the most text: one of the
 * `<article>`s, or what `<main>` holds outside them. A page with neither gives all its paragraphs. Scripts
 * and styles are dropped.
 */
export function articleText(html: string, title: string | null): string {
  const clean = html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, "");
  const headline = title ?? (/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(clean)?.[1] ?? "");
  const main = /<main\b[\s\S]*?<\/main>/i.exec(clean)?.[0] ?? "";
  const blocks = [...(clean.match(ARTICLE) ?? []), main.replace(ARTICLE, "")].map(paragraphsOf);
  const longest = blocks.reduce((best, block) => (lengthOf(block) > lengthOf(best) ? block : best), []);
  const paragraphs = longest.length > 0 ? longest : paragraphsOf(clean);
  return [stripTags(headline), ...paragraphs].filter(Boolean).join("\n\n");
}
