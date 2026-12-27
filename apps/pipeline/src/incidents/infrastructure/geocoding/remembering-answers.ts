import { createHash } from "node:crypto";
import { type Db, schema, sql } from "@habitat/db";
import { type HttpClient, isRejection } from "../../../http/http-client.ts";
import { haltingGeocoding } from "./geocoding-database.ts";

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

/**
 * The same request, however its words are spaced or its parameters ordered. Capitals do count: Georef repeats the street as it was
 * asked, and "JJ Paso" is read as initials while "JJ PASO" is not (see `sameStreet`).
 */
function requestHash(url: string): string {
  const { origin, pathname, searchParams } = new URL(url);
  const query = [...searchParams].map(([name, value]) => [name, value.normalize("NFC").trim().replace(/\s+/g, " ")]).sort();
  return createHash("sha256").update(JSON.stringify([origin, pathname, query])).digest("hex");
}

/**
 * An HTTP client that keeps what a geocoding service answered, so that locating a place again asks nothing until the
 * answer expires. It keeps the answers and nothing of what was read in them, not even whether they had the place: a change
 * to a geocoder applies at once over what is kept, its expiry included, and one that asks something else asks it anew, so
 * there is no version to raise. As the server's address is part of the request, two servers of one service never share
 * answers. A failure is not kept; a query the service rejects for good is, as one that finds nothing. When the database
 * itself fails, the geocoding halts (see `haltingGeocoding`).
 */
export function rememberingAnswers(db: Db, http: HttpClient, { found, now = () => new Date() }: RememberingAnswersOptions): HttpClient {
  /** How long the answer holds, or 0 when it is a failure. */
  function lifetimeOf(url: string, status: number, body: Buffer): number {
    if (isRejection({ status, body })) return NOT_FOUND_FOR_MS;
    if (status !== 200) return 0;
    try {
      return found(url, body) ? FOUND_FOR_MS : NOT_FOUND_FOR_MS;
    } catch {
      return 0;
    }
  }

  return {
    async get(url) {
      const hash = requestHash(url);
      const [kept] = await haltingGeocoding(db.select().from(geocoderAnswers).where(sql`${geocoderAnswers.requestHash} = ${hash}`));
      if (kept) {
        const answer = { status: kept.status, url: kept.url, body: Buffer.from(kept.body) };
        if (now().getTime() - Date.parse(kept.answeredAt) < lifetimeOf(url, answer.status, answer.body)) return answer;
      }
      const response = await http.get(url);
      if (lifetimeOf(url, response.status, response.body) > 0) {
        const answer = { url, status: response.status, body: response.body.toString("utf8"), answeredAt: now().toISOString() };
        await haltingGeocoding(db.insert(geocoderAnswers).values({ requestHash: hash, ...answer }).onConflictDoUpdate({ target: geocoderAnswers.requestHash, set: answer }));
      }
      return response;
    },
  };
}
