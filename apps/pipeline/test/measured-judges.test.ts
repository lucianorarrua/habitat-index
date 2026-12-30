import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_STAGE_SPECS, isMeasuredJudge, judgeFrom, type RecalledIncident, unmeasuredJudgeWarning } from "../src/incidents/index.ts";
import { duplicatePrompt, recallPrompt } from "../src/incidents/infrastructure/llm/prompts.ts";
import { TASKS } from "../src/incidents/infrastructure/llm/structured-stages.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { fakeGeocoder, PLACES } from "./fake-geocoder.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { AIRE, scenario } from "./scenario.ts";

const SAMPLED = judgeFrom("claude-code:claude-sonnet-5-6");

it.each([
  ["the one of the sample", "pairs", SAMPLED.name, true],
  ["the one of the sample, with the notes", "recall", SAMPLED.recall.name, true],
  ["the one of the sample, with the notes, for every pair", "pairs", SAMPLED.recall.name, false],
  ["the one of the sample, for a crime recalled with no date, for the pairs left in doubt", "doubts", SAMPLED.recall.name, false],
  ["the one of the sample, without the notes, for a crime recalled with no date", "recall", SAMPLED.name, false],
  ["the same model behind another provider", "pairs", "anthropic/claude-sonnet-5-6@dedup-v5", false],
  ["the same model with another prompt", "pairs", "claude-code/claude-sonnet-5-6@dedup-v4", false],
  ["the one of the sample, with the notes, for the pairs left in doubt", "doubts", SAMPLED.doubts.name, true],
  ["the default one", "pairs", judgeFrom(DEFAULT_STAGE_SPECS.judge).name, false],
  ["the default one, with the notes", "recall", judgeFrom(DEFAULT_STAGE_SPECS.judge).recall.name, false],
] as const)("%s (for %s, %s) was measured: %s", (_, use, name, measured) => {
  expect(isMeasuredJudge(use, name)).toBe(measured);
});

it("warns about a judge that was not measured for some use, naming it", () => {
  expect(unmeasuredJudgeWarning(SAMPLED)).toBeUndefined();
  const warning = unmeasuredJudgeWarning({ ...SAMPLED, recall: { name: "fake/unmeasured@test-v1" } });
  expect(warning).toContain("judge fake/unmeasured@test-v1 was not measured");
});

// What was measured is the prompt as it was sent: a change of wording needs another version, and another measure.
it.each([
  ["dedup-v5", TASKS.deduplicate.system, duplicatePrompt, "3bdc5f4b04f49fa2"],
  ["dedup-v7", TASKS.recall.system, recallPrompt, "159c579b97d5a640"],
  ["dedup-v8", TASKS.doubts.system, recallPrompt, "ebc3757fdde07c0a"],
] as const)("the prompt %s is the one that was measured", (_, system, promptOf, hash) => {
  const incident = {
    ...{ id: "a", crimeType: "robo", occurredOn: "2026-12-01", occurredOnApproximate: true, locationText: "Moreno 3600", neighborhood: null, localityHint: "Santa Fe" },
    ...{ locationPrecision: "address", vehicle: null, title: "Un robo", location: null, geocodedPrecision: null, urbanArea: null, geocoder: null, possibleDuplicateOf: null },
    ...{ status: "pending_review", reviewReason: "unknown_date", dismissalReason: null, excerpt: "Un robo.</note>" },
  } as RecalledIncident;
  const prompts = [null, 51.4].map((distanceMeters) => promptOf({ a: incident, b: { ...incident, reviewReason: null, excerpt: null }, distanceMeters }));
  expect(createHash("sha256").update([system, ...prompts].join("\n")).digest("hex").slice(0, 16)).toBe(hash);
});

describe("a judge that was not measured", () => {
  const llm = fakeLlm({ judgeName: "fake/unmeasured@test-v1", recallName: "fake/unmeasured@test-v2" });
  const georef = fakeGeocoder();
  const pipeline = usePipeline({ llm: llm.stages, geocoders: [georef.geocoder] });
  const { publish, settle } = scenario(pipeline);
  const FAR: [number, number] = [-60.7025, -31.5668];
  const ROBBERY = { crimeType: "robo", locationText: "Moreno 3600", neighborhood: "Roma", localityHint: "Santa Fe", locationPrecision: "address" };

  beforeEach(async () => {
    llm.reset();
    georef.reset();
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadSources([AIRE]);
    llm.judgeSays("same");
    georef.knows("centro", PLACES.downtownSantaFe, "neighborhood");
    georef.knows("lejos", FAR, "neighborhood");
    georef.knows("calle", FAR, "street");
    georef.knows("cerca", [-60.7, -31.6276]);
  });

  async function settleInOrder(...incidents: object[]) {
    for (const [i, incident] of incidents.entries()) {
      llm.script(`nota ${i}.`, { incidents: [{ ...ROBBERY, title: `Robo ${i}`, ...incident }] });
      await settle([await publish(`n${i}`, `Una nota ${i}.`, `2026-12-0${i + 1}`)]);
    }
    return pipeline.extractedIncidents();
  }

  it.each([
    ["two far apart, one placed only in its neighborhood", { locationText: "centro" }, { locationText: "lejos" }],
    ["one with no place and one on the map", { locationText: "sin lugar" }, { locationText: "centro", crimeType: "robo_con_arma" }],
    ["one on the map and one with no place", { locationText: "centro" }, { locationText: "sin lugar" }],
    ["one with no place, in another part of the same city", { locationText: "sin lugar", localityHint: "Colastiné", neighborhood: null }, { locationText: "centro" }],
    ["one only on its street, in another part of the same city", { locationText: "calle", localityHint: "Colastiné" }, { locationText: "centro" }],
    ["one of unknown date and one that happened years before", { locationText: "cerca", occurredOn: "2024-03-05", daysBeforePublication: null }, { locationText: "cerca", undatedPast: true, daysBeforePublication: null }],
  ])("is not asked about %s, neither at first nor when reprocessing", async (_, one, other) => {
    expect(await settleInOrder(one, other)).toHaveLength(2);
    expect((await pipeline.reprocessIncidents()).merged).toEqual([]);

    expect(llm.seen.judge).toEqual([]);
  });

  it.each([
    ["of the same type close together", { locationText: "centro" }, { locationText: "cerca" }],
    ["of related types close together", { locationText: "centro" }, { locationText: "cerca", crimeType: "robo_con_arma" }],
    ["one placed only on its street, that name a place in common", { locationText: "centro" }, { locationText: "calle" }],
    ["one pending with no place, of the same type and town", { locationText: "sin lugar" }, { locationText: "centro" }],
  ])("is still asked about two %s", async (_, one, other) => {
    expect(await settleInOrder(one, other)).toHaveLength(1);
    expect(llm.seen.judge).toHaveLength(1);
    // The joined one is not left waiting for a search that this judge never makes.
    expect(await pipeline.deduplicateIncidents()).toMatchObject({ compared: 0 });
  });

  it("is not asked, once it doubted a near one, about another that no distance tells apart", async () => {
    llm.judgeSays((a, b) => ([a, b].includes("Robo 0") ? "different" : "unsure"));
    await settleInOrder({ locationText: "sin lugar", neighborhood: null }, { locationText: "centro", neighborhood: null });
    llm.seen.judge.length = 0;

    await settleThird({ locationText: "cerca", neighborhood: null });

    expect(llm.seen.judge).toEqual([["Robo 1", "Robo 2"]]);
  });

  async function settleThird(incident: object) {
    llm.script("nota 2.", { incidents: [{ ...ROBBERY, title: "Robo 2", ...incident }] });
    await settle([await publish("n2", "Una nota 2.", "2026-12-03")]);
  }
});

describe("a judge not measured for the pairs left in doubt", () => {
  const llm = fakeLlm({ doubtsName: "fake/unmeasured@test-v1" });
  const georef = fakeGeocoder();
  const pipeline = usePipeline({ llm: llm.stages, geocoders: [georef.geocoder] });
  const { publish, settle } = scenario(pipeline);

  it("is asked neither about them again nor about two crimes of one note", async () => {
    llm.reset();
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadSources([AIRE]);
    llm.notesSay("same");
    georef.knows("Moreno 3600", PLACES.downtownSantaFe, "street");
    const attack = { locationText: "Moreno 3600", locationPrecision: "address" } as const;
    llm.script("mataron", { incidents: [{ ...attack, crimeType: "homicidio" }, { ...attack, crimeType: "herido_arma_fuego" }] });
    llm.script("murió", { incidents: [{ ...attack, crimeType: "homicidio" }] });

    expect(await settle([await publish("a", "Mataron a uno e hirieron a otro."), await publish("b", "Un hombre murió.")])).toHaveLength(3);
    expect(llm.seen.judge).not.toEqual([]);
    expect(llm.seen.doubts).toEqual([]);
  });
});

describe("a judge measured only without the notes", () => {
  const llm = fakeLlm({ recallName: "fake/unmeasured@test-v1" });
  const georef = fakeGeocoder();
  const pipeline = usePipeline({ llm: llm.stages, geocoders: [georef.geocoder] });
  const { publish, settle } = scenario(pipeline);

  it("is not asked to look for a crime recalled with no date, neither at first nor when reprocessing", async () => {
    llm.reset();
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadSources([AIRE]);
    llm.judgeSays("same");
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    const robbery = { crimeType: "robo", locationText: "Moreno 3600", locationPrecision: "address" } as const;
    llm.script("robaron", { incidents: [robbery] });
    llm.script("recuerdan", { incidents: [{ ...robbery, daysBeforePublication: null, undatedPast: true }] });
    await settle([await publish("a", "Robaron.", "2024-03-05")]);
    await settle([await publish("b", "Recuerdan un robo.")]);

    expect((await pipeline.reprocessIncidents()).merged).toEqual([]);
    expect(await pipeline.extractedIncidents()).toHaveLength(2);
    expect(llm.seen.judge).toEqual([]);
  });
});
