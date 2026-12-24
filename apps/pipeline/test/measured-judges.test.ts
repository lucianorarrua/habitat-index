import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_STAGE_SPECS, isMeasuredJudge, judgeFrom, unmeasuredJudgeWarning } from "../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { fakeGeocoder, PLACES } from "./fake-geocoder.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { AIRE, scenario } from "./scenario.ts";

it.each([
  ["the one of the sample", judgeFrom("claude-code:claude-sonnet-5-6").name, true],
  ["the same model behind another provider", "anthropic/claude-sonnet-5-6@dedup-v5", false],
  ["the same model with another prompt", "claude-code/claude-sonnet-5-6@dedup-v4", false],
  ["the default one", judgeFrom(DEFAULT_STAGE_SPECS.judge).name, false],
])("%s (%s) was measured: %s", (_, name, measured) => {
  expect(isMeasuredJudge(name)).toBe(measured);
  if (measured) expect(unmeasuredJudgeWarning(name)).toBeUndefined();
  else expect(unmeasuredJudgeWarning(name)).toContain(name);
});

describe("a judge that was not measured", () => {
  const llm = fakeLlm({ judgeName: "fake/unmeasured@test-v1" });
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
