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

/**
 * A news page's readable text: its headline and the paragraphs of its article (of the whole page when
 * it has no `<article>`), the same shape as the golden set's texts. Scripts and styles are dropped.
 */
export function articleText(html: string, title: string | null): string {
  const clean = html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, "");
  const body = /<article\b[\s\S]*?<\/article>/i.exec(clean)?.[0] ?? clean;
  const headline = title ?? (/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(clean)?.[1] ?? "");
  const paragraphs = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(([, inner]) => stripTags(inner ?? ""))
    .filter((paragraph) => paragraph.length > 0);
  return [stripTags(headline), ...paragraphs].filter(Boolean).join("\n\n");
}
