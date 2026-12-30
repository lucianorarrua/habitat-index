import { connect, sql } from "@habitat/db";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { testDatabaseUrl } from "./env.ts";
import { fakeGeocoder } from "./fake-geocoder.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { AIRE, scenario } from "./scenario.ts";

const llm = fakeLlm();
const georef = fakeGeocoder();
const pipeline = usePipeline({ llm: llm.stages, geocoders: [georef.geocoder] });
const { publish, settle } = scenario(pipeline);
const { db, close } = connect(testDatabaseUrl());
afterAll(close);

/** Four robberies within the radius: the two that are one, and the one that each may be in doubt with. */
const PLACES = { kept: -31.633, absorbed: -31.635, "third of kept": -31.638, "third of absorbed": -31.6276 };
type Name = keyof typeof PLACES;

/** How one of the two may stand before they merge: why it is pending, and whom it may duplicate. */
const STANDINGS = {
  confirmed: [null, null],
  "in doubt with the other": ["possible_duplicate", "other"],
  "in doubt with a third": ["possible_duplicate", "third"],
  "of unknown date": ["unknown_date", null],
  "with no place": ["unresolved_location", null],
  "of unconfirmed cause": ["unconfirmed_cause", null],
  "of unconfirmed cause, in doubt with the other": ["unconfirmed_cause", "other"],
  "of unconfirmed cause, in doubt with a third": ["unconfirmed_cause", "third"],
} as const;
type Before = keyof typeof STANDINGS;

const names = Object.keys(STANDINGS) as Before[];
const PAIRS = names.flatMap((kept) => names.map((absorbed) => ({ kept, absorbed })));

type Ids = Record<string, string>;

/** Where each one stands, by the name it had at first: the one kept may take the other's title. */
const standings = async (ids: Ids): Promise<Record<string, { status: string; reason: string | null; doubts: string | null }>> => {
  const nameOf = (id: string | null) => Object.keys(ids).find((name) => ids[name] === id) ?? null;
  const incidents = await pipeline.extractedIncidents();
  return Object.fromEntries(incidents.map((i) => [String(nameOf(i.id)), { status: i.status, reason: i.reviewReason, doubts: nameOf(i.possibleDuplicateOf) }]));
};

beforeEach(async () => {
  llm.reset();
  georef.reset();
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  await pipeline.loadSources([AIRE]);
});

const hasPlace = (before: Before) => STANDINGS[before][0] !== "unresolved_location";

async function given(before: { kept: Before; absorbed: Before }): Promise<Ids> {
  llm.judgeSays("different");
  const urls = [];
  for (const [i, [title, latitude]] of Object.entries(PLACES).entries()) {
    llm.script(`nota-${i}-fin`, { incidents: [{ crimeType: "robo", title, neighborhood: "Candioti", locationText: `Lugar ${i}`, locationPrecision: "address" }] });
    georef.knows(`Lugar ${i}`, [-60.7, latitude]);
    urls.push(await publish(`nota-${i}-fin`, "Un robo."));
  }
  const ids: Ids = Object.fromEntries((await settle(urls)).map((i) => [i.title, i.id]));
  const stand = async (name: Name, reason: string | null, other: Name | null) =>
    db.execute(sql`UPDATE incident SET status = ${reason ? "pending_review" : "confirmed"}, review_reason = ${reason}, possible_duplicate_of = ${other && ids[other]}::uuid WHERE id = ${ids[name]}`);
  for (const name of ["kept", "absorbed"] as const) {
    const [reason, doubts] = STANDINGS[before[name]];
    const third = `third of ${name}` as const;
    await stand(name, reason, doubts === "third" ? third : doubts && (name === "kept" ? "absorbed" : "kept"));
    if (doubts === "third") await stand(third, "possible_duplicate", name);
    if (!hasPlace(before[name])) await db.execute(sql`UPDATE incident SET location = NULL, geocoded_precision = NULL, urban_area_slug = NULL, location_text = 'un descampado' WHERE id = ${ids[name]}`);
  }
  llm.judgeSays((a, b) => ([a, b].every((title) => ["kept", "absorbed"].includes(title)) ? "same" : "different"));
  await db.execute(sql`TRUNCATE duplicate_verdict`);
  return ids;
}

/** Whether nobody doubts its crime: one with no place lacks only that. */
const isCertain = (before: Before) => [null, "possible_duplicate", "unresolved_location"].includes(STANDINGS[before][0]);
const isUnconfirmed = (before: Before) => STANDINGS[before][0] === "unconfirmed_cause";
const doubtsThird = (before: Before) => STANDINGS[before][1] === "third";

describe("no doubt is left hanging when two Incidents merge", () => {
  it.each(PAIRS)("by a comparison: one $kept absorbs one $absorbed", async ({ kept, absorbed }) => {
    const ids = await given({ kept, absorbed });
    await db.execute(sql`UPDATE incident SET deduplicated_at = NULL WHERE id = ${ids.absorbed!}`);

    await pipeline.deduplicateIncidents();

    const after = await standings(ids);
    expect(Object.keys(after).sort()).toEqual(["kept", "third of absorbed", "third of kept"]);
    for (const { status, reason, doubts } of Object.values(after)) {
      if (reason === "possible_duplicate") expect(doubts).not.toBeNull();
      if (status === "confirmed") expect(doubts).toBeNull();
    }
    if (after.kept!.doubts) expect(after[after.kept!.doubts]!.doubts).toBe("kept");
    if (doubtsThird(absorbed)) expect(after["third of absorbed"]!.doubts).toBe("kept");

    if (isCertain(kept) || isCertain(absorbed)) expect(after.kept!.reason).not.toBe("unconfirmed_cause");
    const isPlaced = hasPlace(kept) || hasPlace(absorbed);
    if (isPlaced) expect(after.kept!.reason).not.toBe("unresolved_location");

    // The model tells the thirds apart: only what neither note settled is still pending.
    await pipeline.reprocessIncidents({ apply: true });
    const settled = await standings(ids);
    expect([settled["third of kept"]!.status, settled["third of absorbed"]!.status]).toEqual(["confirmed", "confirmed"]);
    const isSettled = isPlaced && (isCertain(kept) || isCertain(absorbed));
    const pendingFor = !isPlaced ? "unresolved_location" : isUnconfirmed(kept) || isUnconfirmed(absorbed) ? "unconfirmed_cause" : "unknown_date";
    expect(settled.kept).toMatchObject(isSettled ? { status: "confirmed", reason: null, doubts: null } : { status: "pending_review", reason: pendingFor, doubts: null });
  });

  it.each(PAIRS)("by hand: one $kept absorbs one $absorbed", async ({ kept, absorbed }) => {
    const ids = await given({ kept, absorbed });

    await pipeline.resolveIncident(ids.absorbed!, { action: "merge", into: ids.kept! });

    const after = await standings(ids);
    const isPending = (!hasPlace(kept) && !hasPlace(absorbed)) || (isUnconfirmed(kept) && isUnconfirmed(absorbed)) || (kept === "of unknown date" && absorbed === "of unknown date");
    expect(after.kept).toMatchObject({ status: isPending ? "pending_review" : "confirmed", doubts: isPending && doubtsThird(kept) ? "third of kept" : null });
    // The reviewer looks at it on its own, as when the one it was in doubt with is dismissed.
    if (doubtsThird(absorbed)) expect(after["third of absorbed"]).toMatchObject({ status: "pending_review", reason: "possible_duplicate", doubts: null });
    if (doubtsThird(kept)) expect(after["third of kept"]!.doubts).toBe("kept");
  });
});
