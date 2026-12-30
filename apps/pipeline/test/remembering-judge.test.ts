import { connect, sql } from "@habitat/db";
import { afterAll, beforeEach, expect, it } from "vitest";
import { type RecalledIncident, rememberingJudge } from "../src/incidents/index.ts";
import { testDatabaseUrl } from "./env.ts";
import { fakeLlm } from "./fake-llm.ts";

const { db, close } = connect(testDatabaseUrl());
beforeEach(() => db.execute(sql`TRUNCATE duplicate_verdict`));
afterAll(close);

const theft = (id: string, excerpt: string | null): RecalledIncident => ({
  id,
  crimeType: "robo",
  occurredOn: "2026-12-01",
  occurredOnApproximate: false,
  locationText: "Moreno al 3600",
  neighborhood: null,
  localityHint: "Santa Fe",
  locationPrecision: "address",
  vehicle: null,
  title: id,
  location: null,
  geocodedPrecision: null,
  urbanArea: "gran-santa-fe",
  geocoder: null,
  status: "confirmed",
  reviewReason: null,
  dismissalReason: null,
  possibleDuplicateOf: null,
  excerpt,
});

it("remembers the verdict on a pair, in either order, but asks again when a note or the prompt's version changes", async () => {
  const asked = async (judgeName: string, a: RecalledIncident, b: RecalledIncident) => {
    const { stages, seen } = fakeLlm({ recallName: judgeName });
    await rememberingJudge(db, stages.judge).recall.judge([{ a, b, distanceMeters: null }]);
    return seen.judge.length;
  };
  const [one, other] = [theft("one", "Un robo."), theft("other", "Otro robo.")];

  expect(await asked("model@v1", one, other)).toBe(1);
  expect(await asked("model@v1", other, one)).toBe(0);
  expect(await asked("model@v1", one, theft("other", "Años atrás ya le habían robado."))).toBe(1);
  expect(await asked("model@v1", one, theft("other", null))).toBe(1);
  expect(await asked("model@v2", one, other)).toBe(1);
});

it("keeps apart what it answered with the notes and without them", async () => {
  const { stages, seen } = fakeLlm({ judgeName: "model@v1", recallName: "model@v2", doubtsName: "model@v3" });
  const judge = rememberingJudge(db, stages.judge);
  const question = { a: theft("one", "Un robo."), b: theft("other", null), distanceMeters: null };

  for (const asked of [judge, judge.recall, judge.doubts, judge, judge.recall, judge.doubts]) await asked.judge([question]);

  expect(seen.judge).toHaveLength(2);
  expect(seen.recalls).toHaveLength(1);
  expect(seen.doubts).toHaveLength(1);
});
