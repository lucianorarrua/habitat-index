import { XMLParser } from "fast-xml-parser";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  // `news:title` and `title` read the same; feeds mix namespaces freely.
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
  // Elements that repeat are always arrays, even when a document has just one.
  isArray: (name) => ["item", "url", "sitemap"].includes(name),
});

export type XmlNode = Record<string, unknown>;

export const parseXml = (text: string) => parser.parse(text) as XmlNode;

/** The text of a node that may come as a plain value, as `{ "#text": ... }` (when it has attributes) or as CDATA. */
export function textOf(node: unknown): string | undefined {
  if (node === undefined || node === null) return undefined;
  if (typeof node === "string" || typeof node === "number") return String(node).trim() || undefined;
  if (Array.isArray(node)) return textOf(node[0]);
  if (typeof node === "object" && "#text" in node) return textOf((node as XmlNode)["#text"]);
  return undefined;
}

/** A date in any format `Date` understands, as ISO 8601; `undefined` if it cannot be read. */
export function isoDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

/** Keeps what is not older than the mark (or has no date) and moves the mark to the newest date seen. */
export function sinceMark<T extends { date?: string }>(entries: T[], mark: string | null) {
  const kept = entries.filter(({ date }) => !mark || !date || date >= mark);
  const latest = entries.reduce<string | null>((max, { date }) => (date && (!max || date > max) ? date : max), mark);
  return { kept, scannedUntil: latest };
}
