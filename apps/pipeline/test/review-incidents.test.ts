import { beforeEach, describe, expect, it } from "vitest";
import { IncidentMergedIntoItself, IncidentNotFound, IncidentWithoutDate, IncidentWithoutLocation } from "../src/incidents/index.ts";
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

  it("an Incident whose date is unknown is never confirmed with the Publication's day; it can be merged into a dated one", async () => {
    const past = { crimeType: "robo", locationText: "Moreno 3600", daysBeforePublication: null, undatedPast: true };
    llm.script("recuerdan", { incidents: [{ ...past, title: "Pasado" }] });
    llm.script("también", { incidents: [{ ...past, title: "Otro pasado" }] });
    llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "Arrebato", locationText: "Moreno 3600" }] });
    llm.judgeSays("different");
    const incidents = await settle([await publish("a", "Recuerdan un robo."), await publish("b", "También uno."), await publish("c", "Un arrebato.")]);
    const id = (title: string) => incidents.find((i) => i.title === title)!.id;

    await expect(pipeline.resolveIncident(id("Pasado"), { action: "confirm" })).rejects.toThrow(IncidentWithoutDate);
    await pipeline.resolveIncident(id("Otro pasado"), { action: "merge", into: id("Pasado") });
    expect(await standing()).toMatchObject({ Pasado: ["pending_review", "unknown_date", 2] });

    await pipeline.resolveIncident(id("Pasado"), { action: "merge", into: id("Arrebato") });
    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 3] });
  });

  it.each(["dismissed by a reviewer", "outside the urban area"])("an Incident with no known date is not confirmed after being %s either", async (how) => {
    const outside = how === "outside the urban area";
    georef.knows("Lejos 100", PLACES.parana);
    llm.script("recuerdan", {
      incidents: [{ crimeType: "robo", title: "Pasado", locationText: outside ? "Lejos 100" : "Moreno 3600", daysBeforePublication: null, undatedPast: true }],
    });
    const [past] = await settle([await publish("a", "Recuerdan un robo.")]);

    if (!outside) await pipeline.resolveIncident(past!.id, { action: "dismiss" });
    expect(await standing()).toEqual({ Pasado: ["dismissed", "unknown_date", 1] });
    const [longitude, latitude] = PLACES.downtownSantaFe;
    await pipeline.resolveIncident(past!.id, { action: "locate", point: { longitude, latitude } });

    await expect(pipeline.resolveIncident(past!.id, { action: "confirm" })).rejects.toThrow(IncidentWithoutDate);
  });

  it("confirming one of two possible duplicates says they are distinct: both are confirmed", async () => {
    const [first] = await possibleDuplicates();

    await pipeline.resolveIncident(first, { action: "confirm" });

    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 1], Cartera: ["confirmed", null, 1] });
    expect(await pipeline.pendingIncidents()).toEqual([]);
  });

  it.each(["confirm", "dismiss"] as const)(
    "to %s one of a pair settles the pair: a partner pending for a doubt of its own keeps it, without the pointer",
    async (action) => {
      llm.script("hallaron", { incidents: [{ crimeType: "homicidio", title: "Hallazgo", unconfirmedCause: true, locationText: "Moreno 3600" }] });
      llm.script("balearon", { incidents: [{ crimeType: "homicidio", title: "Balacera", locationText: "Moreno 3100" }] });
      const [found, shot] = await settle([await publish("hallazgo", "Hallaron muerto a un hombre."), await publish("balacera", "Lo balearon.", "2026-12-02")]);
      expect(found).toMatchObject({ reviewReason: "unconfirmed_cause", possibleDuplicateOf: shot!.id });

      await pipeline.resolveIncident(shot!.id, { action });

      expect((await pipeline.extractedIncidents()).find((i) => i.id === found!.id)).toMatchObject({
        status: "pending_review",
        reviewReason: "unconfirmed_cause",
        possibleDuplicateOf: null,
      });
    },
  );

  it("merging one of two possible duplicates into a third Incident leaves its partner pending for a reviewer, without the pointer", async () => {
    const [first, second] = await possibleDuplicates();
    llm.script("tomé", { incidents: [{ crimeType: "robo", title: "Otro", locationText: "Luján 2500", localityHint: "Santo Tomé" }] });
    georef.knows("Luján 2500", PLACES.santoTome);
    const [, , third] = (await settle([await publish("tome", "Robo en Santo Tomé.", "2026-12-03")])).sort((a, b) => a.title.localeCompare(b.title));
    expect(third).toMatchObject({ title: "Otro", status: "confirmed" });

    await pipeline.resolveIncident(first, { action: "merge", into: third!.id });

    expect(await standing()).toEqual({ Cartera: ["pending_review", "possible_duplicate", 1], Otro: ["confirmed", null, 2] });
    expect((await pipeline.extractedIncidents()).find((i) => i.id === second)?.possibleDuplicateOf).toBeNull();
  });

  it("merging two deaths of unconfirmed cause does not take over the doubt that the absorbed one had about a third", async () => {
    for (const [name, title, place] of [["hallaron", "Hallazgo", "Moreno 3600"], ["cayó", "Caída", "Moreno 3100"], ["apareció", "Aparición", "Moreno 3300"]] as const) {
      llm.script(name, { incidents: [{ crimeType: "homicidio", title, unconfirmedCause: true, locationText: place }] });
    }
    georef.knows("Moreno 3300", [-60.7, -31.63]);
    await settle([await publish("a", "Hallaron a uno."), await publish("b", "Cayó otro.")]);
    llm.judgeSays((a, b) => ([a, b].includes("Hallazgo") ? "different" : "unsure"));
    const incidents = await settle([await publish("c", "Apareció otro.")]);
    const id = (title: string) => incidents.find((i) => i.title === title)!.id;
    expect(incidents.find((i) => i.title === "Hallazgo")).toMatchObject({ possibleDuplicateOf: id("Caída") });
    expect(incidents.find((i) => i.title === "Caída")).toMatchObject({ possibleDuplicateOf: id("Aparición") });

    await pipeline.resolveIncident(id("Caída"), { action: "merge", into: id("Hallazgo") });

    const left = await pipeline.extractedIncidents();
    expect(left.map((i) => [i.title, i.reviewReason, i.possibleDuplicateOf]).sort()).toEqual([
      ["Aparición", "unconfirmed_cause", null],
      ["Hallazgo", "unconfirmed_cause", null],
    ]);
  });

  it("refuses to confirm one with no location, which would leave it off the map and out of the pending list", async () => {
    llm.script("descampado", { incidents: [{ crimeType: "robo", title: "Descampado", locationText: "un descampado" }] });
    const [pending] = await settle([await publish("descampado", "Robo en un descampado.")]);

    await expect(pipeline.resolveIncident(pending!.id, { action: "confirm" })).rejects.toThrow(IncidentWithoutLocation);
    await expect(pipeline.resolveIncident(pending!.id, { action: "confirm" })).rejects.toThrow(/locate <longitude> <latitude>.*dismiss/);
    expect(await standing()).toEqual({ Descampado: ["pending_review", "unresolved_location", 1] });
  });

  it("dismissing one of two possible duplicates leaves the other pending for a reviewer to look at on its own", async () => {
    const [first, second] = await possibleDuplicates();

    await pipeline.resolveIncident(first, { action: "dismiss" });

    expect((await pipeline.extractedIncidents()).find((i) => i.id === second)).toMatchObject({
      status: "pending_review",
      reviewReason: "possible_duplicate",
      possibleDuplicateOf: null,
    });
  });

  it("merging one possible duplicate into the other leaves one confirmed Incident with both Publications", async () => {
    const [first, second] = await possibleDuplicates();

    await pipeline.resolveIncident(second, { action: "merge", into: first });

    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 2] });
  });

  it("merging a vehicle theft into another type of crime stores no vehicle, and keeps the locality only the theft named", async () => {
    llm.script("moto", {
      incidents: [{ crimeType: "robo_vehiculo", title: "Moto", locationText: "Moreno 3600", localityHint: "Santa Fe", vehicle: "motorcycle" }],
    });
    llm.script("asalto", { incidents: [{ crimeType: "robo_con_arma", title: "Asalto", locationText: "Moreno 3600", localityHint: null }] });
    const extracted = await settle([await publish("moto", "Robaron una moto."), await publish("asalto", "Un asalto.")]);
    const idOf = (title: string) => extracted.find((i) => i.title === title)!.id;

    await pipeline.resolveIncident(idOf("Moto"), { action: "merge", into: idOf("Asalto") });

    expect(await pipeline.extractedIncidents()).toMatchObject([{ title: "Asalto", crimeType: "robo_con_arma", localityHint: "Santa Fe", vehicle: null }]);
  });

  it.each([
    ["a death of unconfirmed cause into a wounded person", "Hallazgo", "Baleado"],
    ["a wounded person into a death of unconfirmed cause", "Baleado", "Hallazgo"],
  ])("merging %s does not make it a confirmed homicide", async (_, absorbed, into) => {
    llm.script("hallaron", { incidents: [{ crimeType: "homicidio", title: "Hallazgo", unconfirmedCause: true, locationText: "Moreno 3100" }] });
    llm.script("balearon", { incidents: [{ crimeType: "herido_arma_fuego", title: "Baleado", locationText: "Moreno 3600" }] });
    await settle([await publish("balacera", "Lo balearon."), await publish("hallazgo", "Hallaron muerto a un hombre.", "2026-12-02")]);
    const byTitle = Object.fromEntries((await pipeline.extractedIncidents()).map((i) => [i.title, i.id]));

    await pipeline.resolveIncident(byTitle[absorbed]!, { action: "merge", into: byTitle[into]! });

    expect(await pipeline.extractedIncidents()).toMatchObject([{ crimeType: "herido_arma_fuego", title: "Baleado", status: "confirmed" }]);
    expect(await standing()).toEqual({ Baleado: ["confirmed", null, 2] });
  });

  describe.each(["lesiones", "herido_arma_fuego"] as const)("merging a death of unconfirmed cause and a pending %s, whichever absorbs the other", (crimeType) => {
    it.each([
      ["possible_duplicate", "Pelea", "Hallazgo"],
      ["possible_duplicate", "Hallazgo", "Pelea"],
      ["unresolved_location", "Pelea", "Hallazgo"],
      ["unresolved_location", "Hallazgo", "Pelea"],
    ])("pending for %s: %s into %s confirms the crime nobody doubts", async (reason, absorbed, into) => {
      const locationText = reason === "possible_duplicate" ? "Moreno 3100" : "un descampado";
      llm.script("hallaron", { incidents: [{ crimeType: "homicidio", title: "Hallazgo", unconfirmedCause: true, locationText: "Moreno 3600" }] });
      llm.script("pelea", { incidents: [{ crimeType, title: "Pelea", locationText }] });
      const urls = [await publish("hallazgo", "Hallaron muerto a un hombre."), await publish("pelea", "Una pelea.")];
      if (reason === "possible_duplicate") {
        // The model cannot tell it from this one, so both are left pending.
        llm.script("gresca", { incidents: [{ crimeType, title: "Gresca", locationText: "Moreno 3600" }] });
        urls.push(await publish("gresca", "Una gresca."));
      }
      const idOf = Object.fromEntries((await settle(urls)).map((i) => [i.title, i.id]));
      expect(await standing()).toMatchObject({ Hallazgo: ["pending_review", "unconfirmed_cause", 1], Pelea: ["pending_review", reason, 1] });

      await pipeline.resolveIncident(idOf[absorbed]!, { action: "merge", into: idOf[into]! });

      expect((await pipeline.extractedIncidents()).find((i) => i.id === idOf[into])).toMatchObject({ crimeType, title: "Pelea", status: "confirmed", reviewReason: null });
      expect((await standing()).Pelea).toEqual(["confirmed", null, 2]);
    });
  });

  it("merging two deaths of unconfirmed cause leaves one pending for that, until a reviewer confirms it", async () => {
    llm.script("hallaron", { incidents: [{ crimeType: "homicidio", title: "Hallazgo", unconfirmedCause: true, locationText: "Moreno 3600" }] });
    llm.script("cayó", { incidents: [{ crimeType: "homicidio", title: "Caída", unconfirmedCause: true, locationText: "Moreno 3100" }] });
    const [first, second] = await settle([await publish("hallazgo", "Hallaron muerto a un hombre."), await publish("caida", "Un hombre cayó.", "2026-12-02")]);

    await pipeline.resolveIncident(second!.id, { action: "merge", into: first!.id });

    expect(await standing()).toEqual({ [first!.title]: ["pending_review", "unconfirmed_cause", 2] });
    expect((await pipeline.pendingIncidents()).map((i) => [i.id, i.possibleDuplicateOf])).toEqual([[first!.id, null]]);

    await pipeline.resolveIncident(first!.id, { action: "confirm" });

    expect(await standing()).toEqual({ [first!.title]: ["confirmed", null, 2] });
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

  it("locating one records the reviewer, not the geocoder that placed it before, as what placed it", async () => {
    llm.script("estafa", { incidents: [{ crimeType: "cuento_del_tio", title: "Estafa", locationText: "Moreno 3600" }] });
    const [pending] = await settle([await publish("estafa", "Una estafa.")]);
    expect(pending?.provenance.geocoder).toBe("fake-georef");

    await pipeline.resolveIncident(pending!.id, { action: "locate", point: { longitude: -60.7, latitude: -31.6278 } });

    expect(await pipeline.extractedIncidents()).toMatchObject([
      { location: { longitude: -60.7, latitude: -31.6278 }, geocodedPrecision: "address", provenance: { geocoder: "reviewer" } },
    ]);
  });

  it("locating one outside the urban area dismisses it", async () => {
    llm.script("descampado", { incidents: [{ crimeType: "robo", title: "Descampado", locationText: "un descampado" }] });
    const [pending] = await settle([await publish("descampado", "Robo en un descampado.")]);

    const [longitude, latitude] = PLACES.recreo;
    await pipeline.resolveIncident(pending!.id, { action: "locate", point: { longitude, latitude } });

    expect(await pipeline.extractedIncidents()).toMatchObject([{ status: "dismissed", dismissalReason: "outside_urban_area" }]);
  });

  it.each([
    ["the same id", (id: string) => id, (id: string) => id],
    ["the same id, the second in capitals", (id: string) => id, (id: string) => id.toUpperCase()],
    ["the same id, the first in capitals", (id: string) => id.toUpperCase(), (id: string) => id],
  ])("refuses to merge an Incident into itself, which would lose it with its Publications: %s", async (_, absorbed, into) => {
    const [first] = await possibleDuplicates();
    const before = await pipeline.extractedIncidents();

    await expect(pipeline.resolveIncident(absorbed(first), { action: "merge", into: into(first) })).rejects.toThrow(IncidentMergedIntoItself);

    const after = await pipeline.extractedIncidents();
    expect(after).toEqual(before);
    expect(after.map((i) => i.publicationUrls.length)).toEqual([1, 1]);
  });

  it("settles the pair too when the id is given in capitals", async () => {
    const [first] = await possibleDuplicates();

    await pipeline.resolveIncident(first.toUpperCase(), { action: "confirm" });

    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 1], Cartera: ["confirmed", null, 1] });
  });

  it("an unknown id is an error", async () => {
    await expect(pipeline.resolveIncident("00000000-0000-0000-0000-000000000000", { action: "confirm" })).rejects.toThrow(IncidentNotFound);
  });
});
