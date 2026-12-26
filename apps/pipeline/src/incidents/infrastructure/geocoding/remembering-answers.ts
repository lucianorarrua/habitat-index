import { createHash } from "node:crypto";
import { type Db, schema, sql } from "@habitat/db";
import { type HttpClient, isRejection } from "../../../http/http-client.ts";

const { geocoderAnswers } = schema;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Streets and their numbers seldom move. */
const FOUND_FOR_MS = 180 * DAY_MS;
/** What a service does not have yet, it may add. */
const NOT_FOUND_FOR_MS = 30 * DAY_MS;

export type RememberingAnswersOptions = {
  /** Whether an answer has the place asked for; it throws when the body is no answer of the service's. */
  found: (url: string, body: Buffer) => boolean;
  now?: () => Date;
};

/** The same request, however its words are capitalized, spaced or ordered: the services tell none of that apart. */
function requestHash(url: string): string {
  const { origin, pathname, searchParams } = new URL(url);
  const query = [...searchParams].map(([name, value]) => [name, value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase()]).sort();
  return createHash("sha256").update(JSON.stringify([origin, pathname, query])).digest("hex");
}

/**
 * An HTTP client that keeps what a geocoding service answered, so that locating a place again asks nothing until the
 * answer expires. It keeps the answers and not the places read in them: a change to a geocoder applies at once over what is
 * kept, and one that asks something else asks it anew, so there is no version to raise. As the server's address is part of
 * the request, two servers of one service never share answers. A failure is not kept; a query the service rejects for good
 * is, as one that finds nothing.
 */
export function rememberingAnswers(db: Db, http: HttpClient, { found, now = () => new Date() }: RememberingAnswersOptions): HttpClient {
  /** Whether the answer has the place, or `null` when it is a failure. */
  function outcomeOf(url: string, status: number, body: Buffer): boolean | null {
    if (status !== 200 && !isRejection(status)) return null;
    try {
      // The services explain a rejection in JSON too: a page is somebody else's, such as a proxy.
      if (!isRejection(status)) return found(url, body);
      JSON.parse(body.toString("utf8"));
      return false;
    } catch {
      return null;
    }
  }

  return {
    async get(url) {
      const hash = requestHash(url);
      const [kept] = await db.select().from(geocoderAnswers).where(sql`${geocoderAnswers.requestHash} = ${hash}`);
      if (kept && now().getTime() - Date.parse(kept.answeredAt) < (kept.found ? FOUND_FOR_MS : NOT_FOUND_FOR_MS)) {
        return { status: kept.status, url: kept.url, body: Buffer.from(kept.body) };
      }
      const response = await http.get(url);
      const outcome = outcomeOf(url, response.status, response.body);
      if (outcome !== null) {
        const answer = { url, status: response.status, body: response.body.toString("utf8"), found: outcome, answeredAt: now().toISOString() };
        await db.insert(geocoderAnswers).values({ requestHash: hash, ...answer }).onConflictDoUpdate({ target: geocoderAnswers.requestHash, set: answer });
      }
      return response;
    },
  };
}
