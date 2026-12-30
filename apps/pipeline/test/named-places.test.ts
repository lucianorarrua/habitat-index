import { beforeEach, describe, expect, it } from "vitest";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { fakeGeocoder, PLACES } from "./fake-geocoder.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { AIRE, scenario } from "./scenario.ts";

const llm = fakeLlm();
const georef = fakeGeocoder();
const pipeline = usePipeline({ llm: llm.stages, geocoders: [georef.geocoder] });
const { publish, settle } = scenario(pipeline);

/** Where the geocoder put barrio Favaloro, 11 km from the sector of Colastiné it is about. */
const WRONG_FAVALORO: [number, number] = [-60.7025, -31.5668];
const COLASTINE_NORTE: [number, number] = [-60.605, -31.623];

const WOUNDED = { crimeType: "herido_arma_fuego", title: "Dos personas baleadas", locationText: "casa 122 del barrio Favaloro, Colastiné", neighborhood: "Favaloro", localityHint: "Santa Fe", locationPrecision: "address" };
const DEAD = { crimeType: "homicidio", title: "Homicidio a tiros", locationText: "vivienda en el sector conocido como Favaloro, Colastiné Norte", neighborhood: "Colastiné Norte", localityHint: "Santa Fe", locationPrecision: "neighborhood" };
const UNPLACED = { crimeType: "homicidio", title: "Homicidio sin lugar", locationText: "vivienda 122, barrio Favaloro de Colastiné", neighborhood: "Favaloro", localityHint: "Colastiné", locationPrecision: "neighborhood", daysBeforePublication: 1 };

beforeEach(async () => {
  llm.reset();
  georef.reset();
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  await pipeline.loadSources([AIRE]);
  llm.script("baleados", { incidents: [WOUNDED] });
  llm.script("murió", { incidents: [DEAD] });
  llm.script("sin lugar", { incidents: [UNPLACED] });
  georef.knows(WOUNDED.locationText, WRONG_FAVALORO, "neighborhood");
  georef.knows(DEAD.locationText, COLASTINE_NORTE, "neighborhood");
});

/** Settles each note before the next one is published, so that they are compared in this order. */
async function settleInOrder(...bodies: string[]) {
  for (const [i, body] of bodies.entries()) await settle([await publish(`note-${i}`, body)]);
  return pipeline.extractedIncidents();
}

describe("two Incidents placed only in a neighborhood", () => {
  it("are compared, with no distance, when they name a place in common, however far apart they were put", async () => {
    llm.judgeSays("same");

    const incidents = await settleInOrder("Baleados.", "Murió.");

    expect(incidents).toMatchObject([{ status: "confirmed", crimeType: "homicidio" }]);
    expect(incidents[0]!.publicationUrls).toHaveLength(2);
    expect(llm.seen.distances).toEqual([null]);
  });

  it("are joined even when the model doubts whether a nearer one of the same type is the same", async () => {
    llm.script("bañado", { incidents: [{ ...WOUNDED, title: "Heridos en el bañado", locationText: "bañado de Colastiné Norte", neighborhood: "Colastiné Norte", locationPrecision: "neighborhood" }] });
    georef.knows("bañado de Colastiné Norte", WRONG_FAVALORO, "neighborhood");
    llm.judgeSays((a, b) => ([a, b].includes("Heridos en el bañado") ? "unsure" : "same"));

    const incidents = await settleInOrder("Bañado.", "Murió.", "Baleados.");

    expect(incidents.map((i) => [i.crimeType, i.publicationUrls.length]).sort()).toEqual([
      ["herido_arma_fuego", 1],
      ["homicidio", 2],
    ]);
  });

  it("both stay confirmed when the model is not sure", async () => {
    const incidents = await settleInOrder("Baleados.", "Murió.");

    expect(incidents.map((i) => i.status)).toEqual(["confirmed", "confirmed"]);
    expect(llm.seen.judge).toHaveLength(1);
  });

  it("are not compared when they are far apart and name nothing in common, nor when they name different cities", async () => {
    llm.script("otro", { incidents: [{ ...DEAD, title: "Otro", locationText: "casa del barrio Roma", neighborhood: "Roma" }] });
    llm.script("tomé", { incidents: [{ ...DEAD, title: "En Santo Tomé", locationText: "barrio Favaloro", neighborhood: "Favaloro", localityHint: "Santo Tomé" }] });
    georef.knows("casa del barrio Roma", PLACES.downtownSantaFe, "neighborhood");
    georef.knows("barrio Favaloro", PLACES.santoTome, "neighborhood");
    llm.judgeSays("same");

    const incidents = await settleInOrder("Baleados.", "Otro.", "En Santo Tomé.");

    expect(incidents).toHaveLength(3);
    expect(llm.seen.judge).toEqual([]);
  });
});

it("two put at the same neighborhood point that name it in common both stay confirmed when the model is not sure", async () => {
  llm.script("bañado", { incidents: [{ ...DEAD, crimeType: "homicidio", title: "En el bañado", locationText: "bañado de Colastiné Norte" }] });
  georef.knows("bañado de Colastiné Norte", COLASTINE_NORTE, "neighborhood");

  const incidents = await settleInOrder("Murió.", "Bañado.");

  expect(llm.seen.distances).toEqual([null]);
  expect(incidents.map((i) => i.status)).toEqual(["confirmed", "confirmed"]);
});

describe("an Incident with no place and one already on the map", () => {
  it.each([
    ["first", ["Sin lugar.", "Murió."]],
    ["last", ["Murió.", "Sin lugar."]],
  ])("are compared when they name a place in common, and make one with the known place, when it comes %s", async (_, [first, second]) => {
    llm.judgeSays("same");

    const incidents = await settleInOrder(first!, second!);

    expect(incidents).toMatchObject([{ status: "confirmed", reviewReason: null, location: { longitude: COLASTINE_NORTE[0], latitude: COLASTINE_NORTE[1] } }]);
    expect(incidents[0]!.publicationUrls).toHaveLength(2);
  });

  it.each(["first", "last"])("are compared when one tells the wound and the other the death, when it comes %s", async (order) => {
    llm.judgeSays("same");
    const notes = ["Sin lugar.", "Baleados."];
    if (order === "last") notes.reverse();

    expect(await settleInOrder(notes[0]!, notes[1]!)).toMatchObject([{ status: "confirmed", crimeType: "homicidio" }]);
  });

  it("are compared even while the one on the map waits as a possible duplicate", async () => {
    llm.script("otro homicidio", { incidents: [{ ...DEAD, title: "Otro homicidio", locationText: "un descampado", neighborhood: null }] });
    georef.knows("un descampado", COLASTINE_NORTE, "neighborhood");
    const pending = await settleInOrder("Murió.", "Otro homicidio.");
    expect(pending.map((i) => i.reviewReason)).toEqual(["possible_duplicate", "possible_duplicate"]);
    llm.judgeSays("same");

    expect(await settle([await publish("c", "Sin lugar.")])).toHaveLength(2);
  });

  it.each(["unsure", "different"] as const)("stay apart, the one on the map confirmed, when the model says %s", async (verdict) => {
    llm.judgeSays(verdict);

    const incidents = await settleInOrder("Murió.", "Sin lugar.");

    expect(Object.fromEntries(incidents.map((i) => [i.title, [i.status, i.possibleDuplicateOf]]))).toEqual({
      "Homicidio a tiros": ["confirmed", null],
      "Homicidio sin lugar": ["pending_review", null],
    });
  });

  it("are not compared when the one with no place names nothing in common", async () => {
    llm.script("sin lugar", { incidents: [{ ...UNPLACED, locationText: "una vivienda", neighborhood: null, localityHint: "Santa Fe" }] });
    llm.judgeSays("same");

    expect(await settleInOrder("Murió.", "Sin lugar.")).toHaveLength(2);
    expect(llm.seen.judge).toEqual([]);
  });
});

it("two Incidents a reviewer told apart are not asked about again, even after one absorbs another report", async () => {
  llm.script("hurto uno", { incidents: [{ crimeType: "hurto", title: "Uno", locationText: "Moreno 3600" }] });
  llm.script("hurto dos", { incidents: [{ crimeType: "hurto", title: "Dos", locationText: "Moreno 3100" }] });
  georef.knows("Moreno 3600", PLACES.downtownSantaFe);
  georef.knows("Moreno 3100", [-60.7, -31.6276]);
  await settleInOrder("Hurto uno.", "Hurto dos.");
  const idOf = async (title: string) => (await pipeline.extractedIncidents()).find((i) => i.title === title)!.id;
  await pipeline.resolveIncident(await idOf("Uno"), { action: "confirm" });
  llm.seen.judge.length = 0;
  llm.judgeSays("same");
  // Placed again where it was, "Dos" is compared again with whatever is near.
  await pipeline.resolveIncident(await idOf("Dos"), { action: "locate", point: { longitude: -60.7, latitude: -31.6276 } });
  await pipeline.deduplicateIncidents();

  expect(llm.seen.judge).toEqual([]);
  expect(await pipeline.extractedIncidents()).toHaveLength(2);

  // "Uno" is absorbed by a third one, which is then distinct from "Dos" too.
  llm.script("hurto tres", { incidents: [{ crimeType: "robo_vehiculo", title: "Tres", locationText: "Moreno 3600" }] });
  await settle([await publish("c", "Hurto tres.")]);
  await pipeline.resolveIncident(await idOf("Uno"), { action: "merge", into: await idOf("Tres") });
  llm.seen.judge.length = 0;
  await pipeline.reprocessIncidents({ apply: true });

  expect(llm.seen.judge).toEqual([]);
  expect(await pipeline.extractedIncidents()).toHaveLength(2);
});

it("asks a located one first about those with no place that name a place in common, however many are closer in date", async () => {
  for (const n of [1, 2, 3]) {
    llm.script(`ajeno ${n}`, { incidents: [{ ...UNPLACED, title: `Ajeno ${n}`, locationText: "una vivienda", neighborhood: null, localityHint: null, daysBeforePublication: 0 }] });
  }
  await settleInOrder("Sin lugar.", "Ajeno 1.", "Ajeno 2.", "Ajeno 3.");
  llm.seen.judge.length = 0;
  llm.judgeSays((a, b) => ([a, b].includes("Homicidio sin lugar") && [a, b].includes("Homicidio a tiros") ? "same" : "different"));

  const incidents = await settle([await publish("death", "Murió.")]);

  // Now that it has a place, the one it was joined into asks about the others.
  expect(llm.seen.judge[0]).toEqual(["Homicidio sin lugar", "Homicidio a tiros"]);
  expect(llm.seen.judge.slice(1).map(([, asking]) => asking)).toEqual(Array(3).fill("Homicidio sin lugar"));
  expect(incidents).toHaveLength(4);
});
