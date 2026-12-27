import type { NoteReader } from "../domain/ports.ts";
import type { NotePage } from "../domain/source-check.ts";

/** Fetches a note's page only when the survey did not, and reads it with the pipeline's own functions; a page that fails is part of what is measured. */
export function noteReader(fetchPage: (url: string) => Promise<string>, readPage: (html: string) => NotePage): NoteReader {
  return {
    async read({ url, content }) {
      try {
        return readPage(content ?? (await fetchPage(url)));
      } catch (error) {
        return { headline: "", body: "", error: error instanceof Error ? error.message : String(error) };
      }
    },
  };
}
