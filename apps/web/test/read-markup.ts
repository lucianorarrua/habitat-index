import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** What a visitor reads, one block or table cell after the other, with ` | ` between them. */
export const read = (node: ReactNode): string =>
  renderToStaticMarkup(node)
    .replace(/<\/(p|td|th|li|h\d|caption|dt|dd)>/g, " | ")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ");
