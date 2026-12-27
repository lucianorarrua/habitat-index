import { connect, sql } from "@habitat/db";
import { afterAll, beforeEach, expect, it } from "vitest";
import type { HttpClient } from "../src/http/http-client.ts";
import { sharedPace } from "../src/http/shared-pace.ts";
import { testDatabaseUrl } from "./env.ts";

/** Two connections to the database stand in for two processes of the pipeline. */
const one = connect(testDatabaseUrl());
const other = connect(testDatabaseUrl());
beforeEach(() => one.db.execute(sql`TRUNCATE request_slot`));
afterAll(() => Promise.all([one.close(), other.close()]));

const INTERVAL_MS = 150;
/** Timers and the network add some milliseconds of noise to when each request leaves. */
const NOISE_MS = 25;

function recordingClient() {
  const sentAt: number[] = [];
  const client: HttpClient = {
    async get(url) {
      sentAt.push(performance.now());
      return { status: 200, url, body: Buffer.from("") };
    },
  };
  return { client, sentAt };
}

it("spaces out the requests that two processes send to one host", async () => {
  const { client, sentAt } = recordingClient();
  const ask = async (db: typeof one.db) => {
    const http = sharedPace(db, client, { minIntervalMs: INTERVAL_MS });
    for (let i = 0; i < 4; i++) await http.get("https://photon.example/structured");
  };

  await Promise.all([ask(one.db), ask(other.db)]);

  expect(sentAt).toHaveLength(8);
  const gaps = sentAt.slice(1).map((at, i) => at - sentAt[i]!);
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(INTERVAL_MS - NOISE_MS);
});

it("does not wait for a request recorded in the future, as after the clock was set back", async () => {
  const { client } = recordingClient();
  await one.db.execute(sql`INSERT INTO request_slot (host, reserved_for) VALUES ('photon.example', now() + interval '3 hours')`);
  const start = performance.now();

  await sharedPace(one.db, client, { minIntervalMs: INTERVAL_MS }).get("https://photon.example/structured");

  expect(performance.now() - start).toBeLessThan(1000);
});
