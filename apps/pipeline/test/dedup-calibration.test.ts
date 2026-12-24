import { describe, expect, it } from "vitest";
import { type PlacedGold, summarizeUnlocated, unlocatedMatches } from "../src/evaluation/dedup-calibration.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";

const METERS = 1000;
const DAYS = 3;

/** A located robbery of the urban area; `at` moves it that many kilometres north. */
const located = (publicationId: string, { at = 0, ...overrides }: Partial<PlacedGold> & { at?: number } = {}): PlacedGold => ({
  publicationId,
  publishedOn: "2026-12-10",
  crimeType: "robo",
  occurredOn: "2026-12-10",
  approximate: false,
  locationText: "Bv. Gálvez 1200",
  locality: "Santa Fe",
  neighborhood: null,
  locationPrecision: "address",
  inUrbanArea: true,
  title: "Robo",
  duplicateGroup: null,
  // One degree of latitude is about 111 km.
  place: { point: { longitude: -60.7, latitude: -31.6 + at / 111 }, precision: "address" },
  ...overrides,
});
const unlocated = (overrides: Partial<PlacedGold> = {}) => located("incoming", { place: null, ...overrides });

/** The Publications of the candidates of the only Incident with no place. */
function candidatesOf(incoming: PlacedGold, ...others: PlacedGold[]) {
  const matches = unlocatedMatches([incoming, ...others], METERS, DAYS, GRAN_SANTA_FE.cities);
  expect(matches.map((m) => m.incident)).toEqual([incoming]);
  return matches[0]!.candidates.map((c) => c.publicationId);
}

describe("the located Incidents one with no place could be a report of", () => {
  it("are those within the window of days, both ends included, the closest in date first", () => {
    const candidates = candidatesOf(
      unlocated(),
      located("four-days-before", { occurredOn: "2026-12-06" }),
      located("three-days-before", { occurredOn: "2026-12-07" }),
      located("same-day"),
      located("three-days-after", { occurredOn: "2026-12-13" }),
      located("four-days-after", { occurredOn: "2026-12-14" }),
    );

    expect(candidates).toEqual(["same-day", "three-days-before", "three-days-after"]);
  });

  it("are not in another named town, but may be where either names none", () => {
    const elsewhere = located("santo-tome", { locality: "Santo Tomé" });
    const unnamed = located("unnamed", { locality: null });

    expect(candidatesOf(unlocated(), elsewhere, unnamed)).toEqual(["unnamed"]);
    expect(candidatesOf(unlocated({ locality: null }), elsewhere)).toEqual(["santo-tome"]);
  });

  it("are not of its own Publication, of another type, outside the urban area, or with only their locality found", () => {
    const candidates = candidatesOf(
      unlocated(),
      located("incoming"),
      located("another-type", { crimeType: "hurto" }),
      located("outside", { inUrbanArea: false }),
    );

    expect(candidates).toEqual([]);
    const localityOnly = located("locality-only", { place: { point: { longitude: -60.7, latitude: -31.6 }, precision: "none" } });
    expect(unlocatedMatches([unlocated(), localityOnly], METERS, DAYS, GRAN_SANTA_FE.cities).map((m) => m.candidates)).toEqual([[], []]);
  });

  it("were published the same day or before, never later", () => {
    const candidates = candidatesOf(
      unlocated(),
      located("later", { publishedOn: "2026-12-11" }),
      located("same-day"),
      located("earlier", { publishedOn: "2026-12-09" }),
    );

    expect(candidates).toEqual(["same-day", "earlier"]);
  });

  it("count once when they are nearby reports of one Incident, twice when they lie too far apart to have been merged", () => {
    const first = located("first", { duplicateGroup: "dup-01" });

    expect(candidatesOf(unlocated(), first, located("nearby", { duplicateGroup: "dup-01", at: 0.5 }))).toEqual(["first"]);
    expect(candidatesOf(unlocated(), first, located("distant", { duplicateGroup: "dup-01", at: 5 }))).toEqual(["first", "distant"]);
    expect(candidatesOf(unlocated(), first, located("another-incident", { at: 0.5 }))).toEqual(["first", "another-incident"]);
  });
});

describe("what comparing them would find and cost", () => {
  const LIMIT = 3;
  const incident = unlocated({ duplicateGroup: "dup-01" });
  const right = located("right", { duplicateGroup: "dup-01" });
  const [a, b, c] = [located("a"), located("b"), located("c")];

  it("stops at the right Incident when the model recognizes it, and asks about all of them when it does not", () => {
    expect(summarizeUnlocated([{ incident, candidates: [a, right, b] }], LIMIT)).toEqual({
      unlocated: 1,
      withCandidates: 1,
      withTheirIncident: 1,
      modelCalls: 2,
      modelCallsAtMost: 3,
    });
  });

  it("asks about the first candidates only, up to the limit, and misses the right one behind them", () => {
    expect(summarizeUnlocated([{ incident, candidates: [a, b, c, right] }], LIMIT)).toEqual({
      unlocated: 1,
      withCandidates: 1,
      withTheirIncident: 0,
      modelCalls: 3,
      modelCallsAtMost: 3,
    });
  });

  it("adds every Incident up, those with no candidate costing nothing", () => {
    const matches = [
      { incident, candidates: [right, a] },
      { incident: unlocated(), candidates: [a, b] },
      { incident: unlocated(), candidates: [] },
    ];

    expect(summarizeUnlocated(matches, LIMIT)).toEqual({ unlocated: 3, withCandidates: 2, withTheirIncident: 1, modelCalls: 3, modelCallsAtMost: 4 });
  });
});
