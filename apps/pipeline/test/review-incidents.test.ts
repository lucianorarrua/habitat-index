import { beforeEach, describe, expect, it } from "vitest";
import { IncidentNotFound } from "../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { fakeGeocoder, PLACES } from "./fake-geocoder.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { AIRE, scenario } from "./scenario.ts";

const llm = fakeLlm();
const georef = fakeGeocoder();
const pipeline = usePipeline({ llm: llm.stages, geocoders: [georef.geocoder] });
const { publish, settle } = scenario(pipeline);

/** About 600 m north of downtown Santa Fe: close enough to be a candidate, too far to be sure. */
const CLOSE: [number, number] = [-60.7, -31.6276];

beforeEach(async () => {
  llm.reset();
  georef.reset();
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  await pipeline.loadSources([AIRE]);
  georef.knows("Moreno 3600", PLACES.downtownSantaFe);
  georef.knows("Moreno 3100", CLOSE);
});

/** Two robberies close together that the model cannot tell apart: both end pending as possible duplicates. */
async function possibleDuplicates() {
  llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "Arrebato", locationText: "Moreno 3600" }] });
  llm.script("cartera", { incidents: [{ crimeType: "robo", title: "Cartera", locationText: "Moreno 3100" }] });
  const incidents = await settle([await publish("arrebato", "Un arrebato."), await publish("cartera", "Una cartera.", "2026-12-02")]);
  return incidents.map((i) => i.id) as [string, string];
}

const standing = async () =>
  Object.fromEntries((await pipeline.extractedIncidents()).map((i) => [i.title, [i.status, i.reviewReason, i.publicationUrls.length]]));

describe("review the pending Incidents by hand", () => {
  it("lists the pending Incidents with what made them pending", async () => {
    llm.script("estafa", { incidents: [{ crimeType: "cuento_del_tio", title: "Estafa", locationText: "Moreno 3600" }] });
    llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "Arrebato", locationText: "Moreno 3600" }] });
    await settle([await publish("estafa", "Una estafa."), await publish("arrebato-ok", "Un arrebato.")]);

    expect((await pipeline.pendingIncidents()).map((i) => [i.title, i.reviewReason])).toEqual([["Estafa", "other_type"]]);
  });

  it("confirming one of two possible duplicates says they are distinct: both are confirmed", async () => {
    const [first] = await possibleDuplicates();

    await pipeline.resolveIncident(first, { action: "confirm" });

    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 1], Cartera: ["confirmed", null, 1] });
    expect(await pipeline.pendingIncidents()).toEqual([]);
  });

  it("merging one possible duplicate into the other leaves one confirmed Incident with both Publications", async () => {
    const [first, second] = await possibleDuplicates();

    await pipeline.resolveIncident(second, { action: "merge", into: first });

    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 2] });
  });

  it("dismissing one keeps it out of the map, its Publication stored", async () => {
    llm.script("estafa", { incidents: [{ crimeType: "cuento_del_tio", title: "Estafa", locationText: "Moreno 3600" }] });
    const [pending] = await settle([await publish("estafa", "Una estafa.")]);

    await pipeline.resolveIncident(pending!.id, { action: "dismiss" });

    expect(await standing()).toEqual({ Estafa: ["dismissed", null, 1] });
  });

  it("locating one whose place no geocoder found confirms it where the polygon says, and compares it again", async () => {
    llm.script("descampado", { incidents: [{ crimeType: "robo", title: "Descampado", locationText: "un descampado" }] });
    llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "Arrebato", locationText: "Moreno 3600" }] });
    const [pending] = await settle([await publish("descampado", "Robo en un descampado.")]);
    await settle([await publish("arrebato", "Un arrebato.", "2026-12-02")]);
    llm.judgeSays("same");

    await pipeline.resolveIncident(pending!.id, { action: "locate", point: { longitude: -60.7, latitude: -31.6278 } });
    await pipeline.deduplicateIncidents();

    // Now placed, it turned out to be the robbery another medium reported, and was merged into it.
    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 2] });
  });

  it("locating one outside the urban area dismisses it", async () => {
    llm.script("descampado", { incidents: [{ crimeType: "robo", title: "Descampado", locationText: "un descampado" }] });
    const [pending] = await settle([await publish("descampado", "Robo en un descampado.")]);

    const [longitude, latitude] = PLACES.recreo;
    await pipeline.resolveIncident(pending!.id, { action: "locate", point: { longitude, latitude } });

    expect(await pipeline.extractedIncidents()).toMatchObject([{ status: "dismissed", dismissalReason: "outside_urban_area" }]);
  });

  it("an unknown id is an error", async () => {
    await expect(pipeline.resolveIncident("00000000-0000-0000-0000-000000000000", { action: "confirm" })).rejects.toThrow(IncidentNotFound);
  });
});
