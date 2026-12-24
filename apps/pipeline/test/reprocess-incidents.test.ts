import { beforeEach, describe, expect, it } from "vitest";
import { GEOCODER_FAILURES_LIMIT, IncidentNotFound, IncidentsWaiting, ReprocessBudgetSpent, ReprocessInterrupted } from "../src/incidents/index.ts";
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
/** In Santa Fe too, about 7 km north. */
const FAR: [number, number] = [-60.7025, -31.5668];

beforeEach(async () => {
  llm.reset();
  georef.reset();
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  await pipeline.loadSources([AIRE]);
});

const stored = () => pipeline.extractedIncidents();
const standing = async () => Object.fromEntries((await stored()).map((i) => [i.title, [i.status, i.reviewReason ?? i.dismissalReason, i.publicationUrls.length]]));
const idOf = async (title: string) => (await stored()).find((i) => i.title === title)!.id;

/** Two robberies a wrong point kept apart: today's geocoder puts both at the same place. */
async function keptApartByAWrongPoint() {
  llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "Arrebato", locationText: "Moreno 3600", locationPrecision: "address" }] });
  llm.script("cartera", { incidents: [{ crimeType: "robo", title: "Cartera", locationText: "Moreno 3100", locationPrecision: "address" }] });
  georef.knows("Moreno 3600", PLACES.downtownSantaFe);
  georef.knows("Moreno 3100", FAR);
  await settle([await publish("arrebato", "Un arrebato."), await publish("cartera", "Una cartera.", "2026-12-02")]);
  expect(llm.seen.judge).toEqual([]);
  georef.knows("Moreno 3100", CLOSE);
}

describe("reprocessing the Incidents already stored", () => {
  it("only tells what it would locate elsewhere and merge, until told to apply it; then a second run finds nothing", async () => {
    await keptApartByAWrongPoint();
    llm.judgeSays("same");
    const before = await stored();

    const told = await pipeline.reprocessIncidents();

    expect(told).toMatchObject({
      applied: false,
      relocated: [],
      dismissed: [],
      merged: [{ kept: { title: "Arrebato", occurredOn: "2026-12-01", locationText: "Moreno 3600" }, absorbed: { title: "Cartera", occurredOn: "2026-12-02", locationText: "Moreno 3100" } }],
    });
    expect(await stored()).toEqual(before);

    const applied = await pipeline.reprocessIncidents({ apply: true });

    expect(applied).toEqual({ ...told, applied: true });
    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 2] });
    // The model was asked once in all: applying uses what it answered before.
    expect(llm.seen.judge).toHaveLength(1);

    const after = await stored();
    expect(await pipeline.reprocessIncidents({ apply: true })).toMatchObject({ relocated: [], dismissed: [], merged: [], settled: [] });
    expect(await stored()).toEqual(after);
  });

  it("tells what it locates elsewhere, confirms one that had no place, and dismisses one that turns out to be outside", async () => {
    for (const [key, title] of [["movido", "Movido"], ["perdido", "Perdido"], ["lejano", "Lejano"]] as const) {
      llm.script(key, { incidents: [{ crimeType: "robo", title, locationText: title, neighborhood: null }] });
    }
    georef.knows("Movido", FAR, "neighborhood");
    await settle([await publish("a", "Movido."), await publish("b", "Perdido."), await publish("c", "Lejano.")]);
    georef.knows("Movido", PLACES.colastine, "neighborhood");
    georef.knows("Perdido", PLACES.santoTome);
    georef.knows("Lejano", PLACES.parana, "none");

    const report = await pipeline.reprocessIncidents({ apply: true });

    expect(report.relocated.map(({ incident, from, to }) => [incident.title, from, to]).sort()).toEqual([
      ["Movido", "neighborhood", "neighborhood"],
      ["Perdido", null, "address"],
    ]);
    expect(report.dismissed.map((i) => i.title)).toEqual(["Lejano"]);
    expect(await standing()).toEqual({
      Movido: ["confirmed", null, 1],
      Perdido: ["confirmed", null, 1],
      Lejano: ["dismissed", "outside_urban_area", 1],
    });
  });

  it("keeps the place of one now found less precisely, or not at all, or while the geocoder is down", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "Arrebato", locationText: "Moreno 3600", neighborhood: null }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    const before = await settle([await publish("arrebato", "Un arrebato.")]);

    georef.knows("Moreno 3600", PLACES.parana, "none");
    await pipeline.reprocessIncidents({ apply: true });
    georef.reset();
    await pipeline.reprocessIncidents({ apply: true });
    georef.goDown();
    expect(await pipeline.reprocessIncidents({ apply: true })).toMatchObject({ unchecked: 1 });

    expect(await stored()).toEqual(before);
  });

  it("does not undo what a person settled: two told apart are not asked about, nor a dismissed or hand-placed one touched", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "Arrebato", locationText: "Moreno 3600" }] });
    llm.script("cartera", { incidents: [{ crimeType: "robo", title: "Cartera", locationText: "Moreno 3100" }] });
    llm.script("desmentido", { incidents: [{ crimeType: "danos", title: "Desmentido", locationText: "Moreno 3600" }] });
    llm.script("ubicado", { incidents: [{ crimeType: "hurto", title: "Ubicado", locationText: "un descampado", neighborhood: null }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    georef.knows("Moreno 3100", CLOSE);
    await settle([await publish("a", "Un arrebato."), await publish("b", "Una cartera."), await publish("c", "Desmentido."), await publish("d", "Ubicado.")]);
    await pipeline.resolveIncident(await idOf("Arrebato"), { action: "confirm" });
    await pipeline.resolveIncident(await idOf("Desmentido"), { action: "dismiss" });
    const [longitude, latitude] = PLACES.santoTome;
    await pipeline.resolveIncident(await idOf("Ubicado"), { action: "locate", point: { longitude, latitude } });
    await pipeline.deduplicateIncidents();
    const before = await stored();
    llm.seen.judge.length = 0;
    llm.judgeSays("same");
    georef.knows("un descampado", PLACES.parana);
    georef.knows("Moreno 3600", PLACES.parana);

    expect(await pipeline.reprocessIncidents({ apply: true })).toMatchObject({ relocated: [], dismissed: [], merged: [] });

    expect(await stored()).toEqual(before);
    expect(llm.seen.judge).toEqual([]);
  });

  it("asks the model even about two at the same door on the same day, and merges only what it says is the same", async () => {
    await keptApartByAWrongPoint();
    llm.script("tercero", { incidents: [{ crimeType: "robo", title: "Tercero", locationText: "Moreno 3601", locationPrecision: "address" }] });
    georef.knows("Moreno 3601", FAR);
    await settle([await publish("tercero", "Un tercero.")]);
    georef.knows("Moreno 3601", PLACES.downtownSantaFe);
    llm.judgeSays("different");

    expect((await pipeline.reprocessIncidents({ apply: true })).merged).toEqual([]);

    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 1], Cartera: ["confirmed", null, 1], Tercero: ["confirmed", null, 1] });
  });

  it("takes no confirmed Incident off the map over a doubt, and leaves the possible duplicates it still doubts as they were", async () => {
    await keptApartByAWrongPoint();
    llm.script("hurto uno", { incidents: [{ crimeType: "hurto", title: "Hurto uno", locationText: "Moreno 3600" }] });
    llm.script("hurto dos", { incidents: [{ crimeType: "hurto", title: "Hurto dos", locationText: "Moreno 3100" }] });
    await settle([await publish("h1", "Hurto uno."), await publish("h2", "Hurto dos.")]);
    const before = await standing();
    expect(before).toMatchObject({ "Hurto uno": ["pending_review", "possible_duplicate", 1], "Hurto dos": ["pending_review", "possible_duplicate", 1] });

    await pipeline.reprocessIncidents({ apply: true });

    expect(await standing()).toEqual(before);
    const after = await stored();
    await pipeline.reprocessIncidents({ apply: true });
    expect(await stored()).toEqual(after);
    expect(before).toMatchObject({ Arrebato: ["confirmed", null, 1], Cartera: ["confirmed", null, 1] });
  });

  it("joins one that was pending as a possible duplicate with a confirmed one, and the doubt no longer holds it", async () => {
    const wounded = { crimeType: "herido_arma_fuego", neighborhood: "Colastiné Norte", localityHint: "Santa Fe", locationPrecision: "neighborhood" };
    llm.script("bañado", { incidents: [{ ...wounded, title: "Bañado", locationText: "un descampado", neighborhood: null }] });
    llm.script("murió", { incidents: [{ ...wounded, crimeType: "homicidio", title: "Murió", locationText: "sector Favaloro, Colastiné Norte" }] });
    llm.script("favaloro", { incidents: [{ ...wounded, title: "Favaloro", locationText: "casa 122 del barrio Favaloro, Colastiné", neighborhood: "Favaloro" }] });
    georef.knows("un descampado", PLACES.colastine, "neighborhood");
    georef.knows("sector Favaloro, Colastiné Norte", PLACES.colastine, "neighborhood");
    georef.knows("casa 122 del barrio Favaloro, Colastiné", FAR, "neighborhood");
    await settle([await publish("a", "Bañado.")]);
    await settle([await publish("b", "Murió.")]);
    await settle([await publish("c", "Favaloro.")]);
    expect(await standing()).toEqual({
      Bañado: ["pending_review", "possible_duplicate", 1],
      Murió: ["pending_review", "possible_duplicate", 1],
      Favaloro: ["confirmed", null, 1],
    });
    llm.judgeSays((a, b) => ([a, b].includes("Bañado") ? "unsure" : "same"));

    await pipeline.reprocessIncidents({ apply: true });

    const after = await standing();
    expect(after).toEqual({ Bañado: ["confirmed", null, 1], Murió: ["confirmed", null, 2] });
    await pipeline.reprocessIncidents({ apply: true });
    expect(await standing()).toEqual(after);
  });

  it("keeps on the map a confirmed one joined into one whose possible duplicate was dismissed", async () => {
    llm.script("hurto uno", { incidents: [{ crimeType: "hurto", title: "Uno", locationText: "Moreno 3600" }] });
    llm.script("hurto dos", { incidents: [{ crimeType: "hurto", title: "Dos", locationText: "Moreno 3100" }] });
    llm.script("hurto tres", { incidents: [{ crimeType: "hurto", title: "Tres", locationText: "Moreno 9999" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    georef.knows("Moreno 3100", CLOSE);
    georef.knows("Moreno 9999", FAR);
    await settle([await publish("a", "Hurto uno.")]);
    await settle([await publish("b", "Hurto dos.")]);
    await settle([await publish("c", "Hurto tres.", "2026-12-02")]);
    await pipeline.resolveIncident(await idOf("Dos"), { action: "dismiss" });
    expect(await standing()).toMatchObject({ Uno: ["pending_review", "possible_duplicate", 1], Tres: ["confirmed", null, 1] });
    georef.knows("Moreno 9999", CLOSE);
    llm.judgeSays("same");

    await pipeline.reprocessIncidents({ apply: true });

    expect(await standing()).toMatchObject({ Uno: ["confirmed", null, 2], Dos: ["dismissed", "ruled_out", 1] });
  });

  it("marks a doubt by how both stand once every merge is done", async () => {
    const death = { crimeType: "homicidio", locationText: "Moreno 3600", locationPrecision: "address" };
    llm.script("hallazgo", { incidents: [{ ...death, title: "Hallazgo", unconfirmedCause: true }] });
    llm.script("vecino", { incidents: [{ ...death, title: "Vecino", locationText: "Moreno 3100" }] });
    llm.script("homicidio", { incidents: [{ ...death, title: "Homicidio", locationText: "Moreno 3601" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    georef.knows("Moreno 3100", CLOSE);
    georef.knows("Moreno 3601", [PLACES.downtownSantaFe[0], PLACES.downtownSantaFe[1] - 0.002]);
    await settle([await publish("a", "Un hallazgo.")]);
    await settle([await publish("b", "Un vecino.", "2026-12-02")]);
    await settle([await publish("c", "Un homicidio.", "2026-12-03")]);
    expect(await standing()).toMatchObject({ Hallazgo: ["pending_review", "unconfirmed_cause", 1], Homicidio: ["pending_review", "possible_duplicate", 1] });
    // At another distance, the pair is another question for the model.
    georef.knows("Moreno 3601", [PLACES.downtownSantaFe[0], PLACES.downtownSantaFe[1] - 0.003]);
    llm.judgeSays((a, b) => ([a, b].includes("Vecino") ? "unsure" : "same"));

    await pipeline.reprocessIncidents({ apply: true });

    // The merge confirmed the cause: only the doubt with "Vecino", which both already had, is left.
    const after = await standing();
    expect(after).toEqual({ Hallazgo: ["pending_review", "possible_duplicate", 2], Vecino: ["pending_review", "possible_duplicate", 1] });
    await pipeline.reprocessIncidents({ apply: true });
    expect(await standing()).toEqual(after);
  });

  describe("when one recalls a crime with no date", () => {
    beforeEach(() => {
      const theft = { crimeType: "hurto", neighborhood: null, locationPrecision: "address" } as const;
      llm.script("hurto uno", { incidents: [{ ...theft, title: "Uno", locationText: "Moreno 3600" }] });
      llm.script("hurto dos", { incidents: [{ ...theft, title: "Dos", locationText: "Moreno 3100" }] });
      llm.script("recuerdan", { incidents: [{ ...theft, title: "Pasado", locationText: "Peñaloza 9999", daysBeforePublication: null, undatedPast: true }] });
      georef.knows("Moreno 3600", PLACES.downtownSantaFe);
      georef.knows("Moreno 3100", CLOSE);
      // A wrong point kept it from being compared: today's geocoder puts it by the others.
      georef.knows("Peñaloza 9999", FAR);
    });

    it("joins it with the one stored years before, which keeps its date; then a second run finds nothing", async () => {
      await settle([await publish("a", "Hurto uno.", "2024-03-05")]);
      await settle([await publish("b", "Recuerdan un hurto.")]);
      expect(await standing()).toMatchObject({ Pasado: ["pending_review", "unknown_date", 1] });
      georef.knows("Peñaloza 9999", CLOSE);
      llm.judgeSays("same");

      const report = await pipeline.reprocessIncidents({ apply: true });

      expect(report.merged).toMatchObject([{ kept: { title: "Uno", occurredOn: "2024-03-05" }, absorbed: { title: "Pasado" } }]);
      expect(await stored()).toMatchObject([{ status: "confirmed", occurredOn: "2024-03-05" }]);
      expect(await pipeline.reprocessIncidents({ apply: true })).toMatchObject({ merged: [], settled: [] });
      expect(llm.seen.recalls).toEqual([{ titles: ["Uno", "Pasado"], excerpts: ["a\n\nHurto uno.", "b\n\nRecuerdan un hurto."] }]);
    });

    it("reads no notes to compare two with a date, and changes nothing when the model does not answer about the recalled one", async () => {
      await settle([await publish("a", "Hurto uno.", "2024-03-05")]);
      await settle([await publish("b", "Recuerdan un hurto.")]);
      await settle([await publish("c", "Hurto dos.", "2024-03-05")]);
      expect(llm.seen.judge).toHaveLength(1);
      expect(llm.seen.recalls).toEqual([]);
      georef.knows("Peñaloza 9999", CLOSE);
      const before = await stored();
      llm.judgeFails();

      await expect(pipeline.reprocessIncidents({ apply: true })).rejects.toThrow(ReprocessInterrupted);
      expect(await stored()).toEqual(before);
      // What it knew about the dated pair stood: only the recalled one was asked about, with the notes.
      expect(llm.seen.judge).toHaveLength(2);
      expect(llm.seen.recalls).toHaveLength(1);
    });

    it("joining it with a possible duplicate does not settle that doubt, as a confirmed report would", async () => {
      await settle([await publish("a", "Hurto uno.", "2024-03-05")]);
      await settle([await publish("b", "Hurto dos.", "2024-03-05")]);
      await settle([await publish("c", "Recuerdan un hurto.")]);
      expect(await standing()).toMatchObject({ Uno: ["pending_review", "possible_duplicate", 1], Dos: ["pending_review", "possible_duplicate", 1] });
      georef.knows("Peñaloza 9999", CLOSE);
      llm.judgeSays((a, b) => ([a, b].includes("Pasado") && [a, b].includes("Uno") ? "same" : "unsure"));

      await pipeline.reprocessIncidents({ apply: true });

      expect(await standing()).toEqual({ Uno: ["pending_review", "possible_duplicate", 2], Dos: ["pending_review", "possible_duplicate", 1] });
    });
  });

  it("a person's decision on one that is being merged away waits, and then is told it no longer exists", async () => {
    await keptApartByAWrongPoint();
    const id = await idOf("Cartera");
    llm.judgeSays("same");
    let outcome: Promise<unknown> | undefined;
    llm.onceJudging(async () => {
      outcome = pipeline.resolveIncident(id, { action: "dismiss" }).then(() => "done", (error: unknown) => error);
      // Time for it to reach the Incident, which this run holds.
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    await pipeline.reprocessIncidents({ apply: true });

    expect(await outcome).toBeInstanceOf(IncidentNotFound);
    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 2] });
  });

  it("changes nothing when the model does not answer about some pair", async () => {
    await keptApartByAWrongPoint();
    const before = await stored();
    llm.judgeFails();

    await expect(pipeline.reprocessIncidents({ apply: true })).rejects.toThrow(ReprocessInterrupted);
    expect(await stored()).toEqual(before);
  });

  it("goes by what a person decided while it was locating", async () => {
    await keptApartByAWrongPoint();
    const id = await idOf("Cartera");
    // The dismissal lands once the Incidents were read, and before anything is changed.
    georef.onceAsked(() => pipeline.resolveIncident(id, { action: "dismiss" }));
    llm.judgeSays("same");

    expect(await pipeline.reprocessIncidents({ apply: true })).toMatchObject({ merged: [], dismissed: [] });
    expect(await standing()).toEqual({ Arrebato: ["confirmed", null, 1], Cartera: ["dismissed", "ruled_out", 1] });
  });

  it("changes nothing when the model budget does not cover it", async () => {
    await keptApartByAWrongPoint();
    llm.costEachCall(25);
    await pipeline.assessPublications([await publish("caro", "Una nota que agota el presupuesto.")]);
    const before = await stored();

    await expect(pipeline.reprocessIncidents({ apply: true })).rejects.toThrow(ReprocessBudgetSpent);

    expect(await stored()).toEqual(before);
  });

  it("does not start while an Incident waits for its first comparison", async () => {
    llm.script("nuevo", { incidents: [{ crimeType: "robo", title: "Nuevo", locationText: "Moreno 3600" }] });
    await pipeline.assessPublications([await publish("nuevo", "Uno nuevo.")]);
    await pipeline.geocodeIncidents();

    await expect(pipeline.reprocessIncidents()).rejects.toThrow(IncidentsWaiting);
  });
});

describe("reprocessing while a geocoder fails", () => {
  const fallback = fakeGeocoder("fake-photon");
  const both = usePipeline({ llm: llm.stages, geocoders: [georef.geocoder, fallback.geocoder] });
  const notes = scenario(both);
  const places = async () => (await both.extractedIncidents()).map((i) => [i.title, i.status, i.location]);

  beforeEach(async () => {
    fallback.reset();
    await both.loadUrbanArea(GRAN_SANTA_FE);
    await both.loadSources([AIRE]);
  });

  /** `count` robberies at their own addresses, too many days apart to be compared. */
  async function incidentsAt(count: number) {
    for (let n = 0; n < count; n++) {
      llm.script(`nota ${n}.`, { incidents: [{ crimeType: "robo", title: `Robo ${n}`, locationText: `Moreno ${n}`, neighborhood: null }] });
      georef.knows(`Moreno ${n}`, PLACES.downtownSantaFe);
    }
    llm.judgeSays("different");
    const urls = [];
    for (let n = 0; n < count; n++) urls.push(await notes.publish(`n${n}`, `Una nota ${n}.`, `2026-12-${String(1 + n * 4).padStart(2, "0")}`));
    await notes.settle(urls);
  }

  it.each([
    ["elsewhere", PLACES.colastine, "address"],
    ["outside the urban area", PLACES.parana, "address"],
  ] as const)("leaves unchecked, where it was, one that a later geocoder puts %s", async (_, point, precision) => {
    await incidentsAt(1);
    const before = await places();
    fallback.knows("Moreno 0", [point[0], point[1]], precision);
    georef.goDown();

    expect(await both.reprocessIncidents({ apply: true })).toMatchObject({ relocated: [], dismissed: [], unchecked: 1 });

    expect(await places()).toEqual(before);
  });

  it("stops asking it after several failures in a row, and tells every one left unchecked", async () => {
    const count = GEOCODER_FAILURES_LIMIT + 2;
    await incidentsAt(count);
    const before = await places();
    for (let n = 0; n < count; n++) fallback.knows(`Moreno ${n}`, PLACES.parana, "none");
    georef.goDown();
    georef.queries.length = 0;

    expect(await both.reprocessIncidents({ apply: true })).toMatchObject({ dismissed: [], unchecked: count });

    expect(georef.queries).toHaveLength(GEOCODER_FAILURES_LIMIT);
    expect(await places()).toEqual(before);
  });
});
