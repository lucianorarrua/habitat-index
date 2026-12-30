import { connect, sql } from "@habitat/db";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { LlmHalt } from "../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { testDatabaseUrl } from "./env.ts";
import { fakeGeocoder, PLACES } from "./fake-geocoder.ts";
import { fakeHttp, rss } from "./fake-http.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { AIRE, scenario } from "./scenario.ts";

const llm = fakeLlm();
const georef = fakeGeocoder("fake-georef");
const fallback = fakeGeocoder("fake-photon");
const pipeline = usePipeline({ llm: llm.stages, geocoders: [georef.geocoder, fallback.geocoder] });

const { publish, settle } = scenario(pipeline);
const { db, close } = connect(testDatabaseUrl());
afterAll(close);

beforeEach(async () => {
  llm.reset();
  georef.reset();
  fallback.reset();
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  await pipeline.loadSources([AIRE]);
});

describe("the urban area's polygon decides where an Incident belongs", () => {
  it("an Incident in Colastiné or Santo Tomé belongs to Gran Santa Fe; one in Recreo is dismissed, its Publication kept", async () => {
    llm.script("colastiné", { incidents: [{ crimeType: "robo", locationText: "Ruta 1 km 2", localityHint: "Santa Fe", locationPrecision: "address" }] });
    llm.script("santo tomé", { incidents: [{ crimeType: "hurto", locationText: "Luján 2500", localityHint: "Santo Tomé", locationPrecision: "address" }] });
    llm.script("recreo", { incidents: [{ crimeType: "homicidio", locationText: "Brasil 1700", localityHint: "Recreo", locationPrecision: "address" }] });
    georef.knows("Ruta 1 km 2", PLACES.colastine);
    georef.knows("Luján 2500", PLACES.santoTome);
    georef.knows("Brasil 1700", PLACES.recreo);
    const urls = [
      await publish("colastine", "Robo en Colastiné."),
      await publish("santo-tome", "Hurto en Santo Tomé."),
      await publish("recreo", "Homicidio en Recreo."),
    ];

    const incidents = await settle(urls);

    expect(Object.fromEntries(incidents.map((i) => [i.locationText, [i.urbanArea, i.status, i.dismissalReason]]))).toEqual({
      "Ruta 1 km 2": ["gran-santa-fe", "confirmed", null],
      "Luján 2500": ["gran-santa-fe", "confirmed", null],
      "Brasil 1700": [null, "dismissed", "outside_urban_area"],
    });
    expect((await pipeline.publications()).map((p) => p.url).sort()).toEqual([...urls].sort());
  });
});

describe("geocoding", () => {
  it("asks Georef with the Publication's locality first and the fallback only when Georef fails, recording which one placed it", async () => {
    llm.script("gálvez", { incidents: [{ locationText: "Bv. Gálvez y Rivadavia", localityHint: "Santa Fe", locationPrecision: "intersection" }] });
    llm.script("candioti", {
      incidents: [{ crimeType: "hurto", locationText: "barrio Candioti", neighborhood: "Candioti", locationPrecision: "neighborhood" }],
    });
    georef.knows("Bv. Gálvez y Rivadavia", PLACES.downtownSantaFe, "intersection");
    fallback.knows("Candioti", [-60.69, -31.632], "neighborhood");
    const urls = [await publish("galvez", "Robo en Gálvez."), await publish("candioti", "Robo en Candioti.")];

    const incidents = await settle(urls);

    expect(Object.fromEntries(incidents.map((i) => [i.locationText, [i.provenance.geocoder, i.geocodedPrecision, i.status]]))).toEqual({
      "Bv. Gálvez y Rivadavia": ["fake-georef", "intersection", "confirmed"],
      "barrio Candioti": ["fake-photon", "neighborhood", "confirmed"],
    });
    expect(georef.queries.find((q) => q.precision === "intersection")).toEqual({
      locationText: "Bv. Gálvez y Rivadavia",
      neighborhood: "Candioti",
      locality: "Santa Fe",
      precision: "intersection",
    });
    expect(fallback.queries.map((q) => q.locationText)).toEqual(["barrio Candioti"]);
  });

  it("a place no geocoder resolves leaves the Incident pending review, out of the map", async () => {
    llm.script("descampado", { incidents: [{ locationText: "un descampado", localityHint: "Santa Fe", locationPrecision: "none" }] });

    const [incident] = await settle([await publish("descampado", "Robo en un descampado.")]);

    expect(incident).toMatchObject({ status: "pending_review", reviewReason: "unresolved_location", location: null, urbanArea: null });
  });

  it("when only the locality is found, a locality outside the urban area dismisses it, one inside leaves it pending", async () => {
    llm.script("laguna paiva", { incidents: [{ locationText: null, localityHint: "Laguna Paiva", locationPrecision: "none" }] });
    llm.script("en la ciudad", { incidents: [{ crimeType: "hurto", locationText: null, localityHint: "Santa Fe", locationPrecision: "none" }] });
    fallback.knows("Laguna Paiva", [-60.66, -31.31], "none");
    fallback.knows("Santa Fe", PLACES.downtownSantaFe, "none");

    const incidents = await settle([await publish("paiva", "Balacera en Laguna Paiva."), await publish("ciudad", "Hurto en la ciudad.")]);

    expect(Object.fromEntries(incidents.map((i) => [i.localityHint, [i.status, i.reviewReason, i.dismissalReason, i.location]]))).toEqual({
      "Laguna Paiva": ["dismissed", null, "outside_urban_area", null],
      "Santa Fe": ["pending_review", "unresolved_location", null, null],
    });
  });

  it("a geocoder that is down hands over to the next one; a place only it could have found waits, without holding back the rest", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", locationText: "Moreno 3600", locationPrecision: "address" }] });
    llm.script("kiosco", { incidents: [{ crimeType: "hurto", locationText: "Bv. Gálvez 1500", locationPrecision: "address" }] });
    georef.goDown();
    fallback.knows("Bv. Gálvez 1500", PLACES.downtownSantaFe);
    // The robbery is reported first, and only Georef could place it.
    await pipeline.assessPublications([await publish("arrebato", "Un arrebato."), await publish("kiosco", "Un kiosco.", "2026-12-02")]);

    expect(await pipeline.geocodeIncidents()).toEqual({ placed: 1, unresolved: 0, dismissed: 0, deferred: 1 });
    expect(Object.fromEntries((await pipeline.extractedIncidents()).map((i) => [i.locationText, [i.status, i.provenance.geocoder]]))).toEqual({
      "Moreno 3600": ["confirmed", undefined],
      "Bv. Gálvez 1500": ["confirmed", "fake-photon"],
    });

    // Georef is back: the robbery is placed on the next run.
    georef.reset();
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    expect(await pipeline.geocodeIncidents()).toMatchObject({ placed: 1, deferred: 0 });
  });

  it("placing everything counts once an Incident left waiting, however many passes find it so", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", locationText: "Moreno 3600", locationPrecision: "address" }] });
    llm.script("kiosco", { incidents: [{ crimeType: "hurto", locationText: "Bv. Gálvez 1500", locationPrecision: "address" }] });
    georef.goDown();
    fallback.knows("Bv. Gálvez 1500", PLACES.downtownSantaFe);
    await pipeline.assessPublications([await publish("arrebato", "Un arrebato."), await publish("kiosco", "Un kiosco.")]);

    // The first pass places one and leaves the other waiting; the second finds it still waiting.
    expect((await pipeline.placeIncidents()).geocoding).toEqual({ placed: 1, unresolved: 0, dismissed: 0, deferred: 1 });
  });

  it("however many Incidents wait for a geocoder that is down, a new one is geocoded first, and the run ends", async () => {
    for (const street of ["Moreno 3600", "Moreno 3700", "Moreno 3800"]) {
      llm.script(street.toLowerCase(), { incidents: [{ crimeType: "robo", locationText: street, locationPrecision: "address" }] });
    }
    georef.goDown();
    await pipeline.assessPublications([
      await publish("a", "Robo en moreno 3600."),
      await publish("b", "Robo en moreno 3700."),
      await publish("c", "Robo en moreno 3800."),
    ]);
    // More deferred Incidents than a batch (of 2 here) holds.
    expect(await pipeline.geocodeIncidents(2)).toMatchObject({ placed: 0, deferred: 2 });
    expect(await pipeline.geocodeIncidents(2)).toMatchObject({ placed: 0, deferred: 2 });

    llm.script("kiosco", { incidents: [{ crimeType: "hurto", locationText: "Bv. Gálvez 1500", locationPrecision: "address" }] });
    fallback.knows("Bv. Gálvez 1500", PLACES.downtownSantaFe);
    await pipeline.assessPublications([await publish("kiosco", "Un kiosco.", "2026-12-02")]);

    expect(await pipeline.geocodeIncidents(2)).toEqual({ placed: 1, unresolved: 0, dismissed: 0, deferred: 1 });
    // Running every batch until done stops once only deferred Incidents are left, rather than retrying them forever.
    expect((await pipeline.placeIncidents()).geocoding).toEqual({ placed: 0, unresolved: 0, dismissed: 0, deferred: 3 });
  });
});

/** About 55 m north of downtown Santa Fe, and about 600 m. */
const NEAR: [number, number] = [-60.7, -31.6325];
const FAR_BUT_CLOSE: [number, number] = [-60.7, -31.6276];

describe("deduplication", () => {
  it("two media reporting the same robbery at the same corner on the same day make one Incident with both Publications", async () => {
    llm.script("kiosco", { incidents: [{ crimeType: "robo_con_arma", locationText: "Bv. Gálvez y Rivadavia", locationPrecision: "intersection" }] });
    llm.script("gálvez", { incidents: [{ crimeType: "robo_con_arma", locationText: "Bv. Gálvez 1500", locationPrecision: "address" }] });
    georef.knows("Bv. Gálvez y Rivadavia", PLACES.downtownSantaFe, "intersection");
    fallback.knows("Bv. Gálvez 1500", NEAR);
    const first = await publish("kiosco", "Asaltaron un kiosco.");
    const second = await publish("galvez", "Robo en Gálvez.", "2026-12-01");

    const incidents = await settle([first, second]);

    expect(incidents).toMatchObject([{ status: "confirmed", publicationUrls: [first, second].sort() }]);
    // The later report placed it more precisely: the Incident keeps the address, and the geocoder that found it.
    expect(incidents[0]).toMatchObject({
      locationText: "Bv. Gálvez 1500",
      geocodedPrecision: "address",
      urbanArea: "gran-santa-fe",
      provenance: { geocoder: "fake-photon" },
    });
    expect(llm.seen.judge).toEqual([]);
  });

  it.each([
    ["same", [["confirmed", 2]]],
    ["different", [["confirmed", 1], ["confirmed", 1]]],
  ] as const)("a doubtful pair goes to the model, which merges them when it says %s", async (verdict, expected) => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "Arrebato a una mujer", locationText: "Moreno 3600" }] });
    llm.script("cartera", { incidents: [{ crimeType: "robo", title: "Le robaron la cartera", locationText: "barrio Sur", locationPrecision: "neighborhood" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    fallback.knows("barrio Sur", FAR_BUT_CLOSE, "neighborhood");
    llm.judgeSays(verdict);

    const incidents = await settle([await publish("arrebato", "Un arrebato."), await publish("cartera", "Robo de cartera.", "2026-12-02")]);

    expect(incidents.map((i) => [i.status, i.publicationUrls.length])).toEqual(expected);
    expect(llm.seen.judge).toEqual([["Arrebato a una mujer", "Le robaron la cartera"]]);
  });

  it("when the model is not sure either, both stay apart, pending review, each pointing to the other", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", locationText: "Moreno 3600" }] });
    llm.script("cartera", { incidents: [{ crimeType: "robo", locationText: "barrio Sur", neighborhood: "Sur", locationPrecision: "neighborhood" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    fallback.knows("barrio Sur", FAR_BUT_CLOSE, "neighborhood");
    llm.judgeSays("unsure");

    const [a, b] = await settle([await publish("arrebato", "Un arrebato."), await publish("cartera", "Robo de cartera.")]);

    expect(a).toMatchObject({ status: "pending_review", reviewReason: "possible_duplicate", possibleDuplicateOf: b!.id });
    expect(b).toMatchObject({ status: "pending_review", reviewReason: "possible_duplicate", possibleDuplicateOf: a!.id });
  });

  it("once the month's model budget is spent, a doubtful pair is left to a reviewer", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", locationText: "Moreno 3600" }] });
    llm.script("cartera", { incidents: [{ crimeType: "robo", locationText: "barrio Sur", neighborhood: "Sur", locationPrecision: "neighborhood" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    fallback.knows("barrio Sur", FAR_BUT_CLOSE, "neighborhood");
    llm.judgeSays("same");
    await pipeline.assessPublications([await publish("arrebato", "Un arrebato."), await publish("cartera", "Robo de cartera.")]);
    llm.costEachCall(25);
    await pipeline.assessPublications([await publish("caro", "Una nota que agota el presupuesto.")]);

    await pipeline.geocodeIncidents();
    await pipeline.deduplicateIncidents();

    expect((await pipeline.extractedIncidents()).map((i) => i.reviewReason)).toEqual(["possible_duplicate", "possible_duplicate"]);
    expect(llm.seen.judge).toEqual([]);
  });

  it("records what the model spent deciding duplicates, with and without the notes", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", locationText: "Moreno 3600" }] });
    llm.script("cartera", { incidents: [{ crimeType: "robo", locationText: "barrio Sur", locationPrecision: "neighborhood" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    fallback.knows("barrio Sur", FAR_BUT_CLOSE, "neighborhood");

    await settle([await publish("arrebato", "Un arrebato."), await publish("cartera", "Robo de cartera.")]);

    expect((await pipeline.spendByStage()).find((s) => s.stage === "deduplicate")).toMatchObject({ model: "fake/judge", calls: 2 });
  });

  it("never compares Incidents of another type, too far apart or days apart, nor two that one Publication reports", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", locationText: "Moreno 3600" }] });
    llm.script("hurto", { incidents: [{ crimeType: "hurto", locationText: "Moreno 3600" }] });
    llm.script("lejos", { incidents: [{ crimeType: "robo", locationText: "Santo Tomé centro" }] });
    llm.script("semana", { incidents: [{ crimeType: "robo", locationText: "Moreno 3600", occurredOn: "2026-11-20", daysBeforePublication: null }] });
    llm.script("imprenta", {
      incidents: [
        { crimeType: "danos", locationText: "Peñaloza 5300", daysBeforePublication: 1 },
        { crimeType: "danos", locationText: "Peñaloza 5300", daysBeforePublication: 0 },
      ],
    });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    georef.knows("Peñaloza 5300", PLACES.downtownSantaFe);
    georef.knows("Santo Tomé centro", PLACES.santoTome);
    llm.judgeSays("same");

    const incidents = await settle([
      await publish("arrebato", "Un arrebato."),
      await publish("hurto", "Un hurto."),
      await publish("lejos", "Otro lejos."),
      await publish("semana", "Otro de la semana pasada."),
      await publish("imprenta", "Dos veces la imprenta."),
    ]);

    expect(incidents.map((i) => i.status)).toEqual(Array(6).fill("confirmed"));
    expect(llm.seen.judge).toEqual([]);
  });
});

describe("a pair the model doubts about without its notes", () => {
  const ROBBERY = { crimeType: "robo", locationText: "Moreno 3600", locationPrecision: "address" } as const;

  beforeEach(() => {
    llm.script("kiosco", { incidents: [{ ...ROBBERY, title: "Robo en un kiosco" }] });
    llm.script("comercio", { incidents: [{ ...ROBBERY, title: "Robo en un comercio", locationText: "Moreno 3700" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    georef.knows("Moreno 3700", NEAR);
  });

  const settleBoth = async () => settle([await publish("a", "Robaron un kiosco."), await publish("b", "Robaron un comercio.", "2026-12-02")]);

  it("is asked about again with a note of each, and is one Incident when they tell the same crime", async () => {
    llm.notesSay("same");

    const incidents = await settleBoth();

    expect(incidents).toMatchObject([{ title: "Robo en un kiosco", status: "confirmed" }]);
    expect(incidents[0]!.publicationUrls).toHaveLength(2);
    expect(llm.seen.judge).toHaveLength(1);
    expect(llm.seen.doubts).toEqual([{ titles: ["Robo en un kiosco", "Robo en un comercio"], excerpts: ["a\n\nRobaron un kiosco.", "b\n\nRobaron un comercio."] }]);
  });

  it("stays on the map as two, in no doubt, when the notes tell two crimes", async () => {
    llm.notesSay("different");

    expect((await settleBoth()).map((i) => i.status)).toEqual(["confirmed", "confirmed"]);
  });

  it("is left to a reviewer when the notes do not settle it either", async () => {
    expect((await settleBoth()).map((i) => i.reviewReason)).toEqual(["possible_duplicate", "possible_duplicate"]);
    expect(llm.seen.doubts).toHaveLength(1);
  });

  it("is joined through its notes when reprocessing too", async () => {
    await settleBoth();
    llm.notesSay("same");
    await db.execute(sql`TRUNCATE duplicate_verdict`);

    expect((await pipeline.reprocessIncidents({ apply: true })).merged).toHaveLength(1);
    expect(await pipeline.extractedIncidents()).toHaveLength(1);
  });

  it.each([
    ["the model tells them apart", () => llm.judgeSays("different")],
    ["the model gives no answer", () => llm.judgeFails()],
    ["one has no place, so no doubt takes the other off the map", () => llm.script("kiosco", { incidents: [{ ...ROBBERY, locationText: "sin lugar" }] })],
    ["one has no known date", () => llm.script("kiosco", { incidents: [{ ...ROBBERY, daysBeforePublication: null, undatedPast: true }] })],
  ])("is not asked about with the notes when %s", async (_, given) => {
    llm.notesSay("same");
    given();

    expect(await settleBoth()).toHaveLength(2);
    expect(llm.seen.judge).toHaveLength(1);
    expect(llm.seen.doubts).toEqual([]);
  });
});

describe("two crimes that one note tells", () => {
  const KILLED = { crimeType: "homicidio", title: "Un muerto", locationText: "Moreno 3600", neighborhood: null, locationPrecision: "address" } as const;
  const WOUNDED = { crimeType: "herido_arma_fuego", title: "Un herido", locationText: "Moreno 3700", neighborhood: null, locationPrecision: "address" } as const;

  beforeEach(() => {
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    georef.knows("Moreno 3700", NEAR);
    georef.knows("lejos", PLACES.santoTome);
    llm.judgeSays("same");
    llm.notesSay("same");
  });

  const settleOne = async (...incidents: object[]) => {
    llm.script("ataque", { incidents });
    return settle([await publish("nota", "Un ataque.")]);
  };

  it.each([
    ["killed first", KILLED, WOUNDED],
    ["wounded first", WOUNDED, KILLED],
  ])("are one homicide when they are one attack with a dead and a wounded person, %s", async (_, one, other) => {
    expect(await settleOne(one, other)).toMatchObject([{ crimeType: "homicidio", title: "Un muerto", status: "confirmed" }]);
    expect(llm.seen.judge).toEqual([]);
    expect(llm.seen.doubts.map(({ excerpts }) => excerpts)).toEqual([["nota\n\nUn ataque.", "nota\n\nUn ataque."]]);
    expect(await pipeline.deduplicateIncidents()).toMatchObject({ compared: 0 });
  });

  it.each(["different", "unsure"] as const)("both stay on the map when the model says %s", async (verdict) => {
    llm.notesSay(verdict);

    expect((await settleOne(KILLED, WOUNDED)).map((i) => i.status)).toEqual(["confirmed", "confirmed"]);
    expect(llm.seen.doubts).toHaveLength(1);
  });

  it("are compared by the note that only each of them has, when a later one tells both", async () => {
    llm.script("murió uno", { incidents: [KILLED] });
    llm.script("hirieron a otro", { incidents: [WOUNDED] });
    llm.judgeSays((a, b) => (a === b ? "same" : "different"));
    llm.notesSay("different");
    await settle([await publish("muerte", "Murió uno."), await publish("herida", "Hirieron a otro.")]);
    expect(llm.seen.doubts).toEqual([]);
    llm.notesSay("same");

    const incidents = await settleOne(KILLED, WOUNDED);

    expect(incidents).toMatchObject([{ crimeType: "homicidio" }]);
    expect(incidents[0]!.publicationUrls).toHaveLength(3);
    expect(llm.seen.doubts.at(-1)!.excerpts.sort()).toEqual(["herida\n\nHirieron a otro.", "muerte\n\nMurió uno."]);
  });

  it("are compared again by a later note that only one of them has", async () => {
    llm.notesSay("unsure");
    await settleOne(KILLED, WOUNDED);
    llm.script("murió uno", { incidents: [{ ...KILLED, daysBeforePublication: 1 }] });
    llm.judgeSays((a, b) => (a === b ? "same" : "different"));
    llm.notesSay("same");

    expect(await settle([await publish("muerte", "Murió uno.", "2026-12-02")])).toMatchObject([{ crimeType: "homicidio" }]);
    expect(llm.seen.doubts.at(-1)!.excerpts.sort()).toEqual(["muerte\n\nMurió uno.", "nota\n\nUn ataque."]);
  });

  it.each([
    ["nobody was killed", { ...KILLED, crimeType: "balacera_sin_heridos" }, WOUNDED],
    ["the other is no attack on a person", KILLED, { ...WOUNDED, crimeType: "robo" }],
    ["they are days apart", KILLED, { ...WOUNDED, daysBeforePublication: 2 }],
    ["they are far apart", KILLED, { ...WOUNDED, locationText: "lejos" }],
    ["one is not confirmed", { ...KILLED, unconfirmedCause: true }, WOUNDED],
  ])("are not compared when %s", async (_, one, other) => {
    expect(await settleOne(one, other)).toHaveLength(2);
    expect(llm.seen.doubts).toEqual([]);
  });

  it("are never compared again once a reviewer told them apart", async () => {
    llm.notesSay("unsure");
    const [one, other] = await settleOne(KILLED, WOUNDED);
    await db.execute(sql`INSERT INTO distinct_incident (incident_id, other_id) VALUES (least(${one!.id}::uuid, ${other!.id}::uuid), greatest(${one!.id}::uuid, ${other!.id}::uuid))`);
    llm.notesSay("same");
    await db.execute(sql`TRUNCATE duplicate_verdict`);

    expect((await pipeline.reprocessIncidents()).merged).toEqual([]);
  });
});

describe("an Incident whose date is unknown", () => {
  const OLD = { crimeType: "robo", title: "Un robo pasado", locationText: "Moreno 3600", daysBeforePublication: null, undatedPast: true };

  beforeEach(() => {
    llm.script("recuerdan", { incidents: [OLD] });
    llm.script("asaltaron", { incidents: [{ crimeType: "robo", title: "Un robo", locationText: "Moreno 3600", occurredOn: "2026-11-30", daysBeforePublication: null, dateApproximate: true }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
  });

  it.each([
    ["first", ["Recuerdan un robo.", "Asaltaron a una mujer."]],
    ["last", ["Asaltaron a una mujer.", "Recuerdan un robo."]],
  ])("takes the date of the Publication that tells it, when it comes %s", async (_, [first, second]) => {
    llm.judgeSays("same");

    const incidents = await settle([await publish("una", first!), await publish("otra", second!, "2026-12-02")]);

    expect(incidents).toMatchObject([{ status: "confirmed", reviewReason: null, occurredOn: "2026-11-30" }]);
    expect(incidents[0]!.publicationUrls).toHaveLength(2);
  });

  it("keeps the doubt of the Publication that dates it", async () => {
    llm.script("hallaron", { incidents: [{ crimeType: "robo", title: "Dudoso", unconfirmedCause: true, locationText: "Moreno 3600", occurredOn: "2026-11-30", daysBeforePublication: null }] });
    llm.judgeSays("same");

    const incidents = await settle([await publish("una", "Recuerdan un robo."), await publish("otra", "Hallaron algo.", "2026-12-02")]);

    expect(incidents).toMatchObject([{ status: "pending_review", reviewReason: "unconfirmed_cause", occurredOn: "2026-11-30", occurredOnApproximate: false }]);
  });

  it("gives its place to a dated Incident that was pending only for that, and confirms it", async () => {
    llm.script("sin lugar", { incidents: [{ crimeType: "robo", title: "Sin lugar", locationText: "un comercio", occurredOn: "2026-11-30", daysBeforePublication: null }] });
    llm.judgeSays("same");

    const incidents = await settle([await publish("una", "Un robo sin lugar."), await publish("otra", "Recuerdan un robo.", "2026-12-02")]);

    expect(incidents).toMatchObject([{ status: "confirmed", reviewReason: null, occurredOn: "2026-11-30", locationText: "Moreno 3600" }]);
  });

  it.each(["first", "last"])("never takes a confirmed Incident off the map over a doubt, when it comes %s", async (order) => {
    llm.judgeSays("unsure");
    const notes = ["Recuerdan un robo.", "Asaltaron a una mujer."];
    if (order === "last") notes.reverse();

    const incidents = await settle([await publish("una", notes[0]!), await publish("otra", notes[1]!, "2026-12-02")]);

    expect(Object.fromEntries(incidents.map((i) => [i.title, [i.status, i.reviewReason, i.possibleDuplicateOf]]))).toEqual({
      "Un robo pasado": ["pending_review", "unknown_date", null],
      "Un robo": ["confirmed", null, null],
    });
  });

  it("is not compared with a confirmed one of a related type, so no doubt takes that one off the map", async () => {
    llm.script("hirieron", { incidents: [{ crimeType: "robo_con_arma", title: "Robo a mano armada", locationText: "Moreno 3600", occurredOn: "2026-11-30", daysBeforePublication: null }] });
    llm.judgeSays("unsure");

    const incidents = await settle([await publish("una", "Recuerdan un robo."), await publish("otra", "Hirieron a una mujer.", "2026-12-02")]);

    expect(Object.fromEntries(incidents.map((i) => [i.title, [i.status, i.reviewReason, i.possibleDuplicateOf]]))).toEqual({
      "Un robo pasado": ["pending_review", "unknown_date", null],
      "Robo a mano armada": ["confirmed", null, null],
    });
    expect(llm.seen.judge).toEqual([]);
  });
});

describe("a possible duplicate that a merge changes", () => {
  const ROBBERY = { crimeType: "robo", neighborhood: null, locationPrecision: "address" } as const;

  beforeEach(() => {
    llm.script("kiosco", { incidents: [{ ...ROBBERY, title: "Kiosco", locationText: "Moreno al 3600", locationPrecision: "street" }] });
    llm.script("comercio", { incidents: [{ ...ROBBERY, title: "Comercio", locationText: "Jujuy 3000" }] });
    llm.script("detalle", { incidents: [{ ...ROBBERY, title: "Detalle", locationText: "Moreno 3600", daysBeforePublication: 1 }] });
    fallback.knows("Moreno al 3600", NEAR, "street");
    georef.knows("Jujuy 3000", FAR_BUT_CLOSE);
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
  });

  const standings = async () => {
    const incidents = await pipeline.extractedIncidents();
    const titleOf = (id: string | null) => incidents.find((i) => i.id === id)?.title ?? null;
    return incidents.map((i) => [i.title, i.status, i.reviewReason, titleOf(i.possibleDuplicateOf)]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  };
  const isPair = (a: string, b: string, ...titles: string[]) => titles.includes(a) && titles.includes(b);

  it("is confirmed when it turns out to be the one it was a possible duplicate of", async () => {
    await settle([await publish("a", "Un kiosco."), await publish("b", "Un comercio.")]);
    expect(await standings()).toEqual([
      ["Comercio", "pending_review", "possible_duplicate", "Kiosco"],
      ["Kiosco", "pending_review", "possible_duplicate", "Comercio"],
    ]);
    // The later note is the kiosk's robbery and tells its door; with it, the model recognizes the shop's.
    llm.judgeSays((a, b) => (isPair(a, b, "Kiosco", "Detalle") || isPair(a, b, "Kiosco", "Comercio") ? "same" : "different"));

    const incidents = await settle([await publish("c", "Un detalle.", "2026-12-02")]);

    expect(incidents).toMatchObject([{ status: "confirmed", reviewReason: null, possibleDuplicateOf: null }]);
    expect(incidents[0]!.publicationUrls).toHaveLength(3);
  });

  it("takes over the doubt that the one it absorbs had about a third, which then points to it", async () => {
    llm.script("quiosquero", { incidents: [{ ...ROBBERY, title: "Quiosquero", locationText: "Moreno 3700" }] });
    georef.knows("Moreno 3700", [-60.7, -31.638]);
    await settle([await publish("a", "Un kiosco."), await publish("b", "Un comercio.")]);
    llm.judgeSays((a, b) => (isPair(a, b, "Kiosco", "Quiosquero") ? "unsure" : "different"));
    await settle([await publish("c", "Un quiosquero.")]);
    expect(await standings()).toEqual([
      ["Comercio", "pending_review", "possible_duplicate", "Kiosco"],
      ["Kiosco", "pending_review", "possible_duplicate", "Quiosquero"],
      ["Quiosquero", "pending_review", "possible_duplicate", "Kiosco"],
    ]);
    llm.judgeSays((a, b) => (isPair(a, b, "Kiosco", "Detalle") || isPair(a, b, "Kiosco", "Comercio") ? "same" : "different"));

    await settle([await publish("d", "Un detalle.", "2026-12-02")]);

    expect(await standings()).toEqual([
      ["Comercio", "pending_review", "possible_duplicate", "Quiosquero"],
      ["Quiosquero", "pending_review", "possible_duplicate", "Comercio"],
    ]);
  });

  describe("when a later note tells it is another one", () => {
    /** The kiosk's robbery and the shop's are in doubt; with the note that tells its door, the model says the kiosk's is `one` and no other. */
    const settleAs = async (one: string, ...before: string[]) => {
      georef.knows("Moreno 3700", [-60.7, -31.638]);
      llm.judgeSays((a, b) => (isPair(a, b, "Kiosco", "Comercio") ? "unsure" : "different"));
      await settle([await publish("a", "Un kiosco."), await publish("b", "Un comercio."), ...(await Promise.all(before.map((body) => publish("c", body))))]);
      expect((await standings()).slice(0, 2).map(([title, status, , other]) => [title, status, other])).toEqual([
        ["Comercio", "pending_review", "Kiosco"],
        ["Kiosco", "pending_review", "Comercio"],
      ]);
      llm.judgeSays((a, b) => (isPair(a, b, "Kiosco", "Detalle") || isPair(a, b, "Kiosco", one) ? "same" : "different"));
      await settle([await publish("d", "Un detalle.", "2026-12-02")]);
      return standings();
    };
    const reprocessed = async () => {
      await pipeline.reprocessIncidents({ apply: true });
      return standings();
    };

    it("the one left in doubt points to the confirmed one that absorbed it, and reprocessing settles it", async () => {
      llm.script("quiosquero", { incidents: [{ ...ROBBERY, title: "Quiosquero", locationText: "Moreno 3700" }] });

      expect(await settleAs("Quiosquero", "Un quiosquero.")).toEqual([
        ["Comercio", "pending_review", "possible_duplicate", "Quiosquero"],
        ["Quiosquero", "confirmed", null, null],
      ]);
      expect(await reprocessed()).toEqual([
        ["Comercio", "confirmed", null, null],
        ["Quiosquero", "confirmed", null, null],
      ]);
    });

    it("one with no known date takes its doubt along with its date, and reprocessing settles both", async () => {
      llm.script("quiosquero", { incidents: [{ ...ROBBERY, title: "Quiosquero", locationText: "Moreno 3700", daysBeforePublication: null, undatedPast: true }] });

      expect(await settleAs("Quiosquero", "Un quiosquero.")).toEqual([
        ["Comercio", "pending_review", "possible_duplicate", "Quiosquero"],
        ["Quiosquero", "pending_review", "possible_duplicate", "Comercio"],
      ]);
      expect(await reprocessed()).toEqual([
        ["Comercio", "confirmed", null, null],
        ["Quiosquero", "confirmed", null, null],
      ]);
    });

    it("one with no place takes its doubt along with its place, and reprocessing settles both", async () => {
      llm.script("quiosquero", { incidents: [{ ...ROBBERY, title: "Quiosquero", locationText: "un descampado", locationPrecision: "none" }] });

      expect(await settleAs("Quiosquero", "Un quiosquero.")).toEqual([
        ["Comercio", "pending_review", "possible_duplicate", "Quiosquero"],
        ["Quiosquero", "pending_review", "possible_duplicate", "Comercio"],
      ]);
      expect(await reprocessed()).toEqual([
        ["Comercio", "confirmed", null, null],
        ["Quiosquero", "confirmed", null, null],
      ]);
    });

    it.each(["kiosco", "comercio"])("a sure crime confirms the one it was in doubt with, whose cause was not confirmed, when that is the %s", async (unsure) => {
      const [title, locationText, locationPrecision] = unsure === "kiosco" ? (["Kiosco", "Moreno al 3600", "street"] as const) : (["Comercio", "Jujuy 3000", "address"] as const);
      llm.script(unsure, { incidents: [{ ...ROBBERY, title, locationText, locationPrecision, unconfirmedCause: true }] });

      expect(await settleAs("Comercio")).toEqual([["Comercio", "confirmed", null, null]]);
      expect(await reprocessed()).toEqual([["Comercio", "confirmed", null, null]]);
    });
  });

  describe("in the run that brings it in", () => {
    /** The shop's robbery is on the map, a note recalls the kiosk's with its door, and then comes the kiosk's own, placed only on its street. */
    const settleKiosk = async () => {
      llm.script("recuerdan", { incidents: [{ ...ROBBERY, title: "Recuerdo", locationText: "Moreno 3600", daysBeforePublication: null, undatedPast: true }] });
      llm.judgeSays("different");
      await settle([await publish("a", "Un comercio."), await publish("b", "Recuerdan un robo.", "2027-02-01")]);
      let asked = 0;
      return async (again: "different" | "unsure", first: "different" | "unsure" = "unsure") => {
        llm.judgeSays((a, b) => (isPair(a, b, "Kiosco", "Recuerdo") ? "same" : asked++ === 0 ? first : again));
        await settle([await publish("c", "Un kiosco.")]);
        expect(asked).toBe(2);
        return standings();
      };
    };

    it("stays on the map when the model tells it apart once it has a better place", async () => {
      const compareKiosk = await settleKiosk();

      expect(await compareKiosk("different")).toEqual([
        ["Comercio", "confirmed", null, null],
        ["Kiosco", "confirmed", null, null],
      ]);
    });

    it("is left in doubt when the model still doubts", async () => {
      const compareKiosk = await settleKiosk();

      expect(await compareKiosk("unsure")).toEqual([
        ["Comercio", "pending_review", "possible_duplicate", "Kiosco"],
        ["Kiosco", "pending_review", "possible_duplicate", "Comercio"],
      ]);
    });

    it("stays on the map when the model only doubts once it has a better place", async () => {
      const compareKiosk = await settleKiosk();

      expect(await compareKiosk("unsure", "different")).toEqual([
        ["Comercio", "confirmed", null, null],
        ["Kiosco", "confirmed", null, null],
      ]);
    });
  });
});

describe("what the model reads of the notes", () => {
  const THEFT = { crimeType: "robo", title: "Un robo", locationText: "Moreno 3600", neighborhood: null, dateApproximate: true } as const;
  const RECALLED = { ...THEFT, title: "Un robo pasado", dateApproximate: false, daysBeforePublication: null, undatedPast: true } as const;

  beforeEach(() => {
    llm.script("robaron", { incidents: [THEFT] });
    llm.script("recuerdan", { incidents: [RECALLED] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
  });

  it.each([
    ["in the order they came out", ["primera", "segunda"]],
    ["the later one first", ["segunda", "primera"]],
  ])("is the first one published of each Incident, only when it looks for a crime recalled with no date, when they arrive %s", async (_, arrivals) => {
    llm.judgeSays("same");
    const days: Record<string, string> = { primera: "2024-12-01", segunda: "2024-12-02" };
    for (const slug of arrivals) await settle([await publish(slug, `Robaron, dice la ${slug}.`, days[slug])]);
    expect(llm.seen.judge).toHaveLength(1);
    expect(llm.seen.recalls).toEqual([]);

    await settle([await publish("recuerdo", "Recuerdan un robo.")]);

    expect(llm.seen.judge).toHaveLength(2);
    expect(llm.seen.recalls).toEqual([{ titles: ["Un robo", "Un robo pasado"], excerpts: ["primera\n\nRobaron, dice la primera.", "recuerdo\n\nRecuerdan un robo."] }]);
  });

  it("is nothing when the note has no text", async () => {
    await settle([await publish("con-texto", "Robaron.", "2024-12-01")]);
    const url = await publish("sin-texto", "Recuerdan un robo.");
    await pipeline.assessPublications([url]);
    await pipeline.geocodeIncidents();
    await db.execute(sql`UPDATE publication SET title = NULL, content = '' WHERE url = ${url}`);

    await pipeline.deduplicateIncidents();

    expect(llm.seen.recalls.map(({ excerpts }) => excerpts)).toEqual([["con-texto\n\nRobaron.", null]]);
  });

  it.each([
    ["two of unknown date", "recuerdan"],
    ["one of unknown date and a dated one", "robaron"],
  ])("is nothing for %s in the usual search, which asks about them once for all", async (_, first) => {
    llm.judgeSays("different");
    await settle([await publish("una", `Una nota: ${first}.`, "2026-12-01")]);
    await settle([await publish("otra", "Otra nota: recuerdan.", "2026-12-02")]);

    expect(llm.seen.judge).toHaveLength(1);
    expect(llm.seen.recalls).toEqual([]);
  });
});

describe("an Incident whose date is unknown and one that happened long before", () => {
  const RECALLED = { crimeType: "homicidio", title: "Un homicidio pasado", neighborhood: null, locationText: "Moreno 3600", daysBeforePublication: null, undatedPast: true } as const;
  const DATED = { crimeType: "homicidio", title: "Un homicidio", neighborhood: null, locationText: "Moreno 3600", locationPrecision: "address" } as const;
  const summary = async () =>
    (await pipeline.extractedIncidents()).map((i) => [i.title, i.status, i.reviewReason, i.occurredOn, i.possibleDuplicateOf, i.publicationUrls.length]).sort((a, b) => String(a[3]).localeCompare(String(b[3])));

  beforeEach(() => {
    llm.script("aniversario", { incidents: [RECALLED] });
    llm.script("mataron", { incidents: [DATED] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
  });

  const dated = () => publish("crimen", "Mataron a un hombre.", "2024-03-05");
  const recalled = () => publish("recuerdo", "Aniversario del crimen.", "2026-12-01");

  it.each(["first", "last"])("become one, with the known date, when it comes %s", async (order) => {
    llm.judgeSays("same");
    const arrivals = order === "first" ? [recalled, dated] : [dated, recalled];
    for (const arrive of arrivals) await settle([await arrive()]);

    expect(await summary()).toEqual([["Un homicidio", "confirmed", null, "2024-03-05", null, 2]]);
  });

  it.each([
    ["first", "different"],
    ["last", "different"],
    ["first", "unsure"],
    ["last", "unsure"],
  ] as const)("stay apart, the dated one on the map, when it comes %s and the model says %s", async (order, verdict) => {
    llm.judgeSays(verdict);
    const arrivals = order === "first" ? [recalled, dated] : [dated, recalled];
    for (const arrive of arrivals) await settle([await arrive()]);

    expect(await summary()).toEqual([
      ["Un homicidio", "confirmed", null, "2024-03-05", null, 1],
      ["Un homicidio pasado", "pending_review", "unknown_date", "2026-12-01", null, 1],
    ]);
    expect(llm.seen.judge).toHaveLength(1);
  });

  it("are not compared when the crime happened after the note that recalls the other", async () => {
    llm.judgeSays("same");

    await settle([await recalled()]);
    await settle([await publish("crimen", "Mataron a un hombre.", "2026-12-20")]);

    expect(llm.seen.judge).toEqual([]);
  });

  describe("a crime of the weeks before the note is not the one it recalls", () => {
    const recent = () => publish("crimen", "Mataron a un hombre.", "2026-11-17");
    const APART = [
      ["Un homicidio", "confirmed", null, "2026-11-17", null, 1],
      ["Un homicidio pasado", "pending_review", "unknown_date", "2026-12-01", null, 1],
    ];

    it.each(["first", "last"])("so they are not compared, when the note comes %s", async (order) => {
      llm.judgeSays("same");
      const arrivals = order === "first" ? [recalled, recent] : [recent, recalled];
      for (const arrive of arrivals) await settle([await arrive()]);

      expect(await summary()).toEqual(APART);
      expect(llm.seen.judge).toEqual([]);
    });

    it.each(["first", "last"])("nor through a later note that recalls the same, when the earlier note comes %s", async (order) => {
      llm.judgeSays("same");
      const later = () => publish("otro-recuerdo", "Otro aniversario del crimen.", "2027-02-01");
      const notes = order === "first" ? [recalled, later] : [later, recalled];
      for (const arrive of [...notes, recent]) await settle([await arrive()]);

      expect(await summary()).toEqual([APART[0], ["Un homicidio pasado", "pending_review", "unknown_date", "2026-12-01", null, 2]]);
    });
  });

  it.each([
    ["29 days before the note, it is not compared", "2026-11-02", "first", 0],
    ["29 days before the note, it is not compared", "2026-11-02", "last", 0],
    ["30 days before the note, it is compared", "2026-11-01", "first", 1],
    ["30 days before the note, it is compared", "2026-11-01", "last", 1],
  ] as const)("when the crime happened %s (%s), when the note comes %s", async (_, day, order, questions) => {
    llm.judgeSays("different");
    const crime = () => publish("crimen", "Mataron a un hombre.", day);
    const arrivals = order === "first" ? [recalled, crime] : [crime, recalled];
    for (const arrive of arrivals) await settle([await arrive()]);

    expect(llm.seen.judge).toHaveLength(questions);
  });

  it.each([
    ["approximate", "exact", "note"],
    ["approximate", "note", "exact"],
    ["exact", "approximate", "note"],
    ["exact", "note", "approximate"],
    ["note", "approximate", "exact"],
    ["note", "exact", "approximate"],
  ] as const)("become one when an exact date puts the crime far enough before the note: %s, %s, %s", async (...order) => {
    llm.script("días atrás", { incidents: [{ ...DATED, dateApproximate: true }] });
    llm.judgeSays("same");
    const arrive = {
      approximate: () => publish("aproximada", "Un crimen de días atrás.", "2026-11-04"),
      exact: () => publish("exacta", "Mataron a un hombre.", "2026-11-01"),
      note: recalled,
    };
    for (const name of order) await settle([await arrive[name]()]);

    expect(await summary()).toEqual([["Un homicidio", "confirmed", null, "2026-11-01", null, 3]]);
  });

  it.each(["the first search", "the search after a join"])("are still compared by the next run when the model stops answering during %s", async (cut) => {
    llm.script("días atrás", { incidents: [{ ...DATED, dateApproximate: true }] });
    llm.judgeSays("same");
    if (cut === "the search after a join") await settle([await publish("aproximada", "Un crimen de días atrás.", "2026-11-04")]);
    await settle([await recalled()]);
    llm.judgeSays((a, b) => {
      if ([a, b].includes("Un homicidio pasado")) throw new LlmHalt("The subscription reached its limit.");
      return "same";
    });
    await expect(publish("exacta", "Mataron a un hombre.", "2026-11-01").then((url) => settle([url]))).rejects.toThrow(LlmHalt);
    expect((await summary()).map(([title]) => title).sort()).toEqual(["Un homicidio", "Un homicidio pasado"]);

    llm.judgeSays("same");
    const asked = llm.seen.judge.length;
    expect(await pipeline.deduplicateIncidents()).toMatchObject({ compared: 1, merged: 1 });

    expect(llm.seen.judge).toHaveLength(asked + 1);
    expect(await summary()).toEqual([["Un homicidio", "confirmed", null, "2026-11-01", null, cut === "the search after a join" ? 3 : 2]]);
    expect(await pipeline.deduplicateIncidents()).toMatchObject({ compared: 0 });
  });

  it.each(["dated first", "dated between", "dated last"])("two notes that recall it months apart end in it, %s", async (order) => {
    llm.judgeSays("same");
    const other = () => publish("otro-recuerdo", "Otro aniversario del crimen.", "2026-08-01");
    const arrivals = order === "dated first" ? [dated, other, recalled] : order === "dated between" ? [other, dated, recalled] : [other, recalled, dated];
    for (const arrive of arrivals) await settle([await arrive()]);

    expect(await summary()).toEqual([["Un homicidio", "confirmed", null, "2024-03-05", null, 3]]);
  });

  it("a dated report takes in every note that recalls it, but never two crimes of one note", async () => {
    llm.script("dos muertes", { incidents: [{ ...RECALLED, title: "Primera" }, { ...RECALLED, title: "Segunda" }] });
    llm.judgeSays((a, b) => ([a, b].includes("Un homicidio") ? "same" : "different"));
    await settle([await publish("dos", "Recuerdan dos muertes.", "2026-12-01")]);
    await settle([await publish("otro-recuerdo", "Aniversario.", "2026-08-01")]);

    await settle([await dated()]);

    expect((await summary()).map(([title, , , , , notes]) => [title, notes])).toEqual([
      ["Un homicidio", 3],
      [expect.stringMatching(/Primera|Segunda/), 1],
    ]);
  });

  it("asks about the three closest in place at most", async () => {
    const around = [["cinco", 0.005], ["uno", 0.001], ["cuatro", 0.004], ["dos", 0.002], ["tres", 0.003]] as const;
    for (const [i, [name, north]] of around.entries()) {
      llm.script(`caso ${name}`, { incidents: [{ ...DATED, title: name, locationText: `Lugar ${name}` }] });
      georef.knows(`Lugar ${name}`, [PLACES.downtownSantaFe[0], PLACES.downtownSantaFe[1] + north]);
      await settle([await publish(name, `El caso ${name}.`, `202${i}-03-05`)]);
    }
    llm.judgeSays("different");

    await settle([await recalled()]);

    expect(llm.seen.judge.map(([candidate]) => candidate)).toEqual(["uno", "dos", "tres"]);
  });

  it.each(["first", "last"])("with no place, are compared when the notes name one in common, and take the known place, when it comes %s", async (order) => {
    llm.script("aniversario", { incidents: [{ ...RECALLED, locationText: "agencia Turismo Oldani", locationPrecision: "neighborhood" }] });
    llm.script("mataron", { incidents: [{ ...DATED, locationText: "Oldani, La Rioja 2400" }] });
    georef.knows("Oldani, La Rioja 2400", PLACES.downtownSantaFe);
    llm.judgeSays("same");
    const arrivals = order === "first" ? [recalled, dated] : [dated, recalled];
    for (const arrive of arrivals) await settle([await arrive()]);

    expect(await summary()).toEqual([["Un homicidio", "confirmed", null, "2024-03-05", null, 2]]);
    expect(llm.seen.distances).toEqual([null]);
  });

  it("are not compared when nothing but the town brings them together, nor with another type of crime", async () => {
    llm.script("sin lugar", { incidents: [{ ...RECALLED, locationText: "una vivienda" }] });
    llm.script("lejos", { incidents: [{ ...RECALLED, locationText: "Peñaloza 9000" }] });
    llm.script("robaron", { incidents: [{ ...RECALLED, crimeType: "robo" }] });
    georef.knows("Peñaloza 9000", [-60.6914, -31.5791]);
    llm.judgeSays("same");
    await settle([await dated()]);

    await settle([await publish("a", "Un crimen sin lugar.", "2026-06-01")]);
    await settle([await publish("b", "Un crimen lejos.", "2026-08-01")]);
    await settle([await publish("c", "Una vez robaron.")]);

    expect(llm.seen.judge).toEqual([]);
  });

  describe("when a third one brings them together", () => {
    const permutations = (names: string[]): string[][] =>
      names.length < 2 ? [names] : names.flatMap((name) => permutations(names.filter((other) => other !== name)).map((rest) => [name, ...rest]));

    // Only here do the two notes meet: one with no place is compared with a placed one only when they name a place in common.
    it.each([["crime", "vague", "placed"], ["vague", "crime", "placed"], ["vague", "placed", "crime"]])("two notes that recall it, one with no place: %s, %s, %s", async (...order) => {
      llm.script("vaga", { incidents: [{ ...RECALLED, title: "Sin lugar", locationText: "una vivienda" }] });
      llm.judgeSays("same");
      const arrive = { crime: dated, vague: () => publish("vaga", "Una nota vaga.", "2026-12-02"), placed: recalled };
      for (const name of order) await settle([await arrive[name as keyof typeof arrive]()]);

      expect(await summary()).toEqual([["Un homicidio", "confirmed", null, "2024-03-05", null, 3]].map((row) => [expect.any(String), ...row.slice(1)]));
    });

    it.each(permutations(["wounded", "death", "recalled"]))("a wounded person who died, recalled years later: %s, %s, %s", async (...order) => {
      llm.script("balearon", { incidents: [{ ...DATED, crimeType: "herido_arma_fuego", title: "Un herido" }] });
      llm.judgeSays("same");
      const arrive = { wounded: () => publish("herido", "Balearon a un hombre.", "2024-03-04"), death: dated, recalled };
      for (const name of order) await settle([await arrive[name as keyof typeof arrive]()]);

      expect((await summary()).map(([, status, , , , notes]) => [status, notes])).toEqual([["confirmed", 3]]);
    });
  });

  it("asks about one at the same address before others put at the same point only for their neighborhood", async () => {
    for (const [i, name] of ["uno", "dos", "tres"].entries()) {
      llm.script(`caso ${name}`, { incidents: [{ ...DATED, title: name, locationText: `Zona ${name}`, locationPrecision: "neighborhood" }] });
      georef.knows(`Zona ${name}`, PLACES.downtownSantaFe, "neighborhood");
      await settle([await publish(name, `El caso ${name}.`, `202${i}-03-05`)]);
    }
    await settle([await dated()]);
    llm.judgeSays("different");

    await settle([await recalled()]);

    expect(llm.seen.judge[0]).toEqual(["Un homicidio", "Un homicidio pasado"]);
    expect(llm.seen.judge).toHaveLength(3);
  });

  it("placed kilometers away on its street, is compared with no distance when the notes name the street", async () => {
    llm.script("aniversario", { incidents: [{ ...RECALLED, crimeType: "otro", locationText: "José Gollán al 10.100" }] });
    llm.script("mataron", { incidents: [{ ...DATED, crimeType: "otro", locationText: "calle Gollán al 10.100" }] });
    fallback.knows("José Gollán al 10.100", [-60.735449, -31.5780986], "street");
    georef.knows("calle Gollán al 10.100", [-60.7325356, -31.5646769]);
    llm.judgeSays("same");
    await settle([await dated()]);
    await settle([await recalled()]);

    expect(await summary()).toEqual([["Un homicidio", "pending_review", "other_type", "2024-03-05", null, 2]]);
    expect(llm.seen.distances).toEqual([null]);
  });
});

describe("the same crime, told differently", () => {
  /** In Santa Fe too, about 9 km north: where a geocoder may put a street it knows no corner of. */
  const ELSEWHERE_IN_TOWN: [number, number] = [-60.6914, -31.5791];

  beforeEach(() => {
    llm.script("baleado", { incidents: [{ crimeType: "herido_arma_fuego", title: "Hombre baleado", locationText: "Lamadrid al fondo", locationPrecision: "intersection" }] });
    llm.script("detenido", { incidents: [{ crimeType: "herido_arma_fuego", title: "Herido de varios disparos", locationText: "Lamadrid y Jujuy", locationPrecision: "intersection" }] });
    llm.script("murió", { incidents: [{ crimeType: "homicidio", title: "Homicidio a tiros", locationText: "Lamadrid y Jujuy", locationPrecision: "intersection" }] });
    fallback.knows("Lamadrid al fondo", ELSEWHERE_IN_TOWN, "street");
    georef.knows("Lamadrid y Jujuy", PLACES.downtownSantaFe, "intersection");
  });

  it("placed only on its street, kilometers away, it is still compared, with no distance, and takes the exact corner", async () => {
    llm.judgeSays("same");
    const first = await publish("ataque", "Un hombre baleado.");
    const second = await publish("arresto", "Un detenido.", "2026-12-02");

    const incidents = await settle([first, second]);

    expect(incidents).toMatchObject([
      { status: "confirmed", geocodedPrecision: "intersection", locationText: "Lamadrid y Jujuy", publicationUrls: [first, second].sort() },
    ]);
    expect(llm.seen.judge).toEqual([["Hombre baleado", "Herido de varios disparos"]]);
  });

  it.each(["different", "unsure"] as const)("placed only on a street, both stay confirmed, apart, when the model says %s", async (verdict) => {
    llm.judgeSays(verdict);

    const incidents = await settle([await publish("ataque", "Un hombre baleado."), await publish("muerte", "El herido murió.")]);

    expect(incidents.map((i) => [i.status, i.possibleDuplicateOf])).toEqual([["confirmed", null], ["confirmed", null]]);
    expect(llm.seen.judge).toHaveLength(1);
  });

  it("of related types at a known distance, both stay confirmed when the model says they are different", async () => {
    llm.judgeSays("different");

    const incidents = await settle([await publish("arresto", "Un detenido."), await publish("muerte", "El herido murió.")]);

    expect(incidents.map((i) => [i.status, i.possibleDuplicateOf])).toEqual([["confirmed", null], ["confirmed", null]]);
    expect(llm.seen.judge).toHaveLength(1);
  });

  it("of related types at a known distance, both are left pending, each pointing to the other, when the model is not sure", async () => {
    llm.judgeSays("unsure");

    const [a, b] = await settle([await publish("arresto", "Un detenido."), await publish("muerte", "El herido murió.")]);

    expect(a).toMatchObject({ status: "pending_review", reviewReason: "possible_duplicate", possibleDuplicateOf: b!.id });
    expect(b).toMatchObject({ status: "pending_review", reviewReason: "possible_duplicate", possibleDuplicateOf: a!.id });
  });

  it.each([
    ["at a known distance, both are left pending", "Un detenido.", ["possible_duplicate", "possible_duplicate"]],
    ["placed only on a street, both stay confirmed", "Un hombre baleado.", [null, null]],
  ])("once the month's model budget is spent, %s", async (_, wounded, reasons) => {
    llm.judgeSays("same");
    await pipeline.assessPublications([await publish("herido", wounded), await publish("muerte", "El herido murió.")]);
    llm.costEachCall(25);
    await pipeline.assessPublications([await publish("caro", "Una nota que agota el presupuesto.")]);

    await pipeline.geocodeIncidents();
    await pipeline.deduplicateIncidents();

    expect((await pipeline.extractedIncidents()).map((i) => i.reviewReason)).toEqual(reasons);
    expect(llm.seen.judge).toEqual([]);
  });

  it("a doubt about one does not stop the search: the one the model recognizes afterwards absorbs it", async () => {
    llm.script("tiroteo", { incidents: [{ crimeType: "balacera_sin_heridos", title: "Tiroteo", locationText: "Lamadrid y Jujuy", locationPrecision: "intersection" }] });
    llm.script("pelea", { incidents: [{ crimeType: "lesiones", title: "Pelea", locationText: "Jujuy 3000", locationPrecision: "address" }] });
    georef.knows("Jujuy 3000", FAR_BUT_CLOSE);
    llm.judgeSays((a) => (a === "Pelea" ? "same" : "unsure"));

    const incidents = await settle([
      await publish("tiros", "Un tiroteo."),
      await publish("golpes", "Una pelea."),
      await publish("muerte", "El herido murió.", "2026-12-02"),
    ]);

    // The fight, now a homicide, is compared again: that doubt takes neither off the map.
    expect(llm.seen.judge).toEqual([["Tiroteo", "Homicidio a tiros"], ["Pelea", "Homicidio a tiros"], ["Tiroteo", "Homicidio a tiros"]]);
    expect(incidents.map((i) => [i.crimeType, i.status, i.publicationUrls.length]).sort()).toEqual([
      ["balacera_sin_heridos", "confirmed", 1],
      ["homicidio", "confirmed", 2],
    ]);
  });

  it("of related types at the same point, they are compared even when each note names another town", async () => {
    llm.script("murió", { incidents: [{ crimeType: "homicidio", localityHint: "Colastiné", locationText: "Lamadrid y Jujuy", locationPrecision: "intersection" }] });
    llm.judgeSays("same");

    const incidents = await settle([await publish("arresto", "Un detenido."), await publish("muerte", "El herido murió.")]);

    expect(incidents).toMatchObject([{ crimeType: "homicidio", status: "confirmed" }]);
  });

  it("asks first about the ones that name a place in common, however far they were placed", async () => {
    // Three armed robberies 700, 750 and 800 m away (north, south and west), and the same robbery, put kilometers away on its street.
    const nearby = [["uno", [-60.7, -31.6267]], ["dos", [-60.7, -31.6397]], ["tres", [-60.7084, -31.633]]] as [string, [number, number]][];
    for (const [name, point] of nearby) {
      llm.script(`asalto ${name}`, { incidents: [{ crimeType: "robo_con_arma", title: `Asalto ${name}`, neighborhood: null, locationText: `Kiosco ${name}`, locationPrecision: "address" }] });
      georef.knows(`Kiosco ${name}`, point);
    }
    llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "Arrebato", neighborhood: null, locationText: "Lamadrid", locationPrecision: "street" }] });
    llm.script("cartera", { incidents: [{ crimeType: "robo", title: "Cartera", neighborhood: null, locationText: "Lamadrid y Jujuy", locationPrecision: "intersection" }] });
    fallback.knows("Lamadrid", ELSEWHERE_IN_TOWN, "street");
    llm.judgeSays("different");
    await settle([
      ...(await Promise.all(nearby.map(([name]) => publish(name, `Un asalto ${name}.`)))),
      await publish("arrebato", "Un arrebato."),
    ]);
    // The first four were compared with each other as they came in: only the last report's questions count.
    llm.seen.judge.length = 0;

    await settle([await publish("cartera", "Una cartera.", "2026-12-02")]);

    expect(llm.seen.judge).toEqual([["Arrebato", "Cartera"], ["Asalto uno", "Cartera"], ["Asalto dos", "Cartera"]]);
  });

  it("is not compared by street when neither the street nor the neighborhood match", async () => {
    llm.script("tiroteo", { incidents: [{ crimeType: "herido_arma_fuego", locationText: "Peñaloza al fondo", neighborhood: "Yapeyú", locationPrecision: "street" }] });
    fallback.knows("Peñaloza al fondo", ELSEWHERE_IN_TOWN, "street");
    llm.judgeSays("same");

    await settle([await publish("arresto", "Un detenido."), await publish("otro", "Un tiroteo.")]);

    expect(llm.seen.judge).toEqual([]);
  });

  it.each([
    ["the death is reported later", ["detenido", "murió"]],
    ["the note of the death comes first", ["murió", "detenido"]],
  ])("a wounded person who dies is one homicide with both Publications, when %s", async (_, [first, second]) => {
    llm.judgeSays("same");

    const incidents = await settle([await publish("una", `Nota: ${first}.`), await publish("otra", `Nota: ${second}.`, "2026-12-02")]);

    expect(incidents).toMatchObject([{ status: "confirmed", crimeType: "homicidio", title: "Homicidio a tiros" }]);
    expect(incidents[0]!.publicationUrls).toHaveLength(2);
    expect(llm.seen.judge).toHaveLength(1);
  });

  describe("once a later report changes one", () => {
    /** The model cannot tell whether two wounded are one, but it recognizes both in the note of the death. */
    const knowsTheDeath = () => llm.judgeSays((a, b) => ([a, b].includes("Homicidio a tiros") ? "same" : "unsure"));

    it("compares it again as what it became: two wounded in doubt are one homicide", async () => {
      knowsTheDeath();
      await settle([await publish("ataque", "Un hombre baleado."), await publish("arresto", "Un detenido.")]);
      expect(await pipeline.extractedIncidents()).toHaveLength(2);

      const incidents = await settle([await publish("muerte", "El herido murió.", "2026-12-02")]);

      expect(incidents).toMatchObject([{ crimeType: "homicidio", status: "confirmed", title: "Homicidio a tiros", geocodedPrecision: "intersection" }]);
      expect(incidents[0]!.publicationUrls).toHaveLength(3);
      expect(await pipeline.deduplicateIncidents()).toMatchObject({ compared: 0 });
    });

    it("a doubt left by comparing it again takes neither off the map", async () => {
      llm.script("detenido", { incidents: [{ crimeType: "herido_arma_fuego", title: "Otro herido", locationText: "Jujuy 3000", locationPrecision: "address" }] });
      llm.script("vecino", { incidents: [{ crimeType: "herido_arma_fuego", title: "Vecino herido", locationText: "Lamadrid y Jujuy", locationPrecision: "intersection" }] });
      georef.knows("Jujuy 3000", FAR_BUT_CLOSE);
      llm.judgeSays((a, b) => (a === "Vecino herido" && b === "Homicidio a tiros" ? "same" : [a, b].includes("Homicidio a tiros") ? "unsure" : "different"));
      await settle([await publish("arresto", "Un detenido."), await publish("vecino", "Un vecino.")]);

      const incidents = await settle([await publish("muerte", "El herido murió.", "2026-12-02")]);

      expect(incidents.map((i) => [i.title, i.status, i.publicationUrls.length]).sort()).toEqual([
        ["Homicidio a tiros", "confirmed", 2],
        ["Otro herido", "confirmed", 1],
      ]);
      expect(llm.seen.judge.at(-1)).toEqual(["Otro herido", "Homicidio a tiros"]);
    });

    it("does not compare it again when the report changes neither its type, its place, its date nor where it stands", async () => {
      knowsTheDeath();
      await settle([await publish("ataque", "Un hombre baleado."), await publish("arresto", "Un detenido.")]);
      llm.judgeSays((a, b) => (b === "Otra nota" ? (a === "Herido de varios disparos" ? "same" : "different") : "unsure"));
      llm.script("otra nota", { incidents: [{ crimeType: "herido_arma_fuego", title: "Otra nota", locationText: "Lamadrid y Jujuy", locationPrecision: "intersection", daysBeforePublication: 1 }] });
      llm.seen.judge.length = 0;

      await settle([await publish("otra", "Otra nota.", "2026-12-03")]);

      expect(llm.seen.judge).toEqual([["Herido de varios disparos", "Otra nota"]]);
    });

    it("compares one that a report confirms with those of related types, which a pending one never is", async () => {
      llm.script("cuerpo", { incidents: [{ crimeType: "homicidio", unconfirmedCause: true, title: "Cuerpo hallado", locationText: "Lamadrid y Jujuy", locationPrecision: "intersection" }] });
      llm.judgeSays((a, b) => ([a, b].includes("Hombre baleado") ? "unsure" : "same"));
      await settle([await publish("arresto", "Un detenido."), await publish("hallazgo", "Un cuerpo.")]);
      expect(llm.seen.judge).toEqual([]);

      const incidents = await settle([await publish("muerte", "El herido murió.")]);

      expect(incidents).toMatchObject([{ crimeType: "homicidio", status: "confirmed" }]);
      expect(incidents[0]!.publicationUrls).toHaveLength(3);
    });
  });

  it("a death of unconfirmed cause is not joined to a wounded person: a reviewer decides", async () => {
    llm.script("cuerpo", { incidents: [{ crimeType: "homicidio", unconfirmedCause: true, locationText: "Lamadrid y Jujuy", locationPrecision: "intersection" }] });
    llm.judgeSays("same");

    const incidents = await settle([await publish("arresto", "Un detenido."), await publish("hallazgo", "Un cuerpo.")]);

    expect(incidents.map((i) => i.crimeType).sort()).toEqual(["herido_arma_fuego", "homicidio"]);
    expect(llm.seen.judge).toEqual([]);
  });
});

describe("a follow-up settles a pending Incident", () => {
  beforeEach(() => {
    llm.script("hallaron muerto", { incidents: [{ crimeType: "homicidio", unconfirmedCause: true, locationText: "Ayacucho 227" }] });
    georef.knows("Ayacucho 227", PLACES.downtownSantaFe);
    georef.knows("Ayacucho 200", NEAR);
  });

  it("a later note that confirms the crime confirms it, and the Incident gathers both Publications", async () => {
    llm.script("confirmaron", { incidents: [{ crimeType: "homicidio", locationText: "Ayacucho 200", daysBeforePublication: 1 }] });
    const first = await publish("hallazgo", "Hallaron muerto a un hombre.");
    const pending = await settle([first]);
    expect(pending).toMatchObject([{ status: "pending_review", reviewReason: "unconfirmed_cause" }]);

    const followUp = await publish("autopsia", "Confirmaron que fue un homicidio.", "2026-12-02");
    const incidents = await settle([followUp]);

    expect(incidents).toMatchObject([{ id: pending[0]!.id, status: "confirmed", reviewReason: null, publicationUrls: [followUp, first].sort() }]);
  });

  it("a later note that rules the crime out dismisses it", async () => {
    llm.script("accidente", { incidents: [{ crimeType: "homicidio", ruledOut: true, locationText: "Ayacucho 200", daysBeforePublication: 1 }] });
    const first = await publish("hallazgo", "Hallaron muerto a un hombre.");
    const followUp = await publish("accidente", "Fue un accidente doméstico.", "2026-12-02");

    const incidents = await settle([first, followUp]);

    expect(incidents).toMatchObject([{ status: "dismissed", dismissalReason: "ruled_out", publicationUrls: [followUp, first].sort() }]);
  });

  it.each([
    ["confirms", { crimeType: "homicidio", locationText: "Ayacucho 200", daysBeforePublication: 1 }, ["pending_review", "possible_duplicate"]],
    ["rules out", { crimeType: "homicidio", ruledOut: true, locationText: "Ayacucho 200", daysBeforePublication: 1 }, ["pending_review", "unconfirmed_cause"]],
  ] as const)("a later note that %s the crime does not settle its doubt about a possible duplicate", async (_case, note, expected) => {
    llm.script("otro muerto", { incidents: [{ crimeType: "homicidio", locationText: "Ayacucho 100" }] });
    llm.script("la autopsia", { incidents: [{ ...note }] });
    georef.knows("Ayacucho 100", FAR_BUT_CLOSE);
    const first = await publish("hallazgo", "Hallaron muerto a un hombre.");
    const [pending] = await settle([first]);
    // Another death nearby the model cannot tell apart: the first keeps its own doubt and now points to it.
    await settle([await publish("otro", "Otro muerto cerca.")]);
    expect((await pipeline.extractedIncidents()).find((i) => i.id === pending!.id)).toMatchObject({
      reviewReason: "unconfirmed_cause",
      possibleDuplicateOf: expect.any(String),
    });

    await settle([await publish("autopsia", "La autopsia.", "2026-12-02")]);

    const incident = (await pipeline.extractedIncidents()).find((i) => i.id === pending!.id);
    expect([incident?.status, incident?.reviewReason]).toEqual(expected);
  });

  it("a note that rules out a crime never dismisses a confirmed Incident: it stays apart, dismissed", async () => {
    llm.script("balearon", { incidents: [{ crimeType: "homicidio", locationText: "Ayacucho 227" }] });
    llm.script("accidente", { incidents: [{ crimeType: "homicidio", ruledOut: true, locationText: "Ayacucho 200" }] });

    const incidents = await settle([await publish("balearon", "Lo balearon."), await publish("accidente", "Fue un accidente.", "2026-12-02")]);

    expect(incidents.map((i) => i.status).sort()).toEqual(["confirmed", "dismissed"]);
  });
});

describe("a follow-up settles a pending Incident that has no place", () => {
  /** A robbery in a place no geocoder finds: pending on its location. */
  const unplaced = (overrides = {}) => ({ crimeType: "robo", title: "Robo sin lugar", locationText: "un descampado", neighborhood: null, locationPrecision: "none", ...overrides }) as const;

  async function pendingWithoutPlace(overrides = {}) {
    llm.script("descampado", { incidents: [unplaced(overrides)] });
    const [pending] = await settle([await publish("descampado", "Robo en un descampado.")]);
    expect(pending).toMatchObject({ status: "pending_review", location: null });
    return pending!;
  }

  it("a later note that places it confirms it there, and the Incident gathers both Publications", async () => {
    const pending = await pendingWithoutPlace();
    llm.script("moreno", { incidents: [{ crimeType: "robo", title: "Robo en Moreno", locationText: "Moreno 3600", locationPrecision: "address" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    llm.judgeSays("same");

    const incidents = await settle([await publish("moreno", "Robo en moreno al 3600.", "2026-12-02")]);

    expect(incidents).toMatchObject([
      {
        id: pending.id,
        status: "confirmed",
        reviewReason: null,
        location: { longitude: PLACES.downtownSantaFe[0], latitude: PLACES.downtownSantaFe[1] },
        urbanArea: "gran-santa-fe",
        provenance: { geocoder: "fake-georef" },
      },
    ]);
    expect(incidents[0]!.publicationUrls).toHaveLength(2);
    expect(llm.seen.judge).toEqual([["Robo sin lugar", "Robo en Moreno"]]);
  });

  it("a later note that confirms the crime but still gives no place leaves it pending on its location alone", async () => {
    const pending = await pendingWithoutPlace({ crimeType: "homicidio", unconfirmedCause: true });
    expect(pending.reviewReason).toBe("unconfirmed_cause");
    llm.script("autopsia", { incidents: [unplaced({ crimeType: "homicidio", locationText: "un campo" })] });
    llm.judgeSays("same");

    const incidents = await settle([await publish("autopsia", "La autopsia confirmó el crimen.", "2026-12-02")]);

    expect(incidents).toMatchObject([{ id: pending.id, status: "pending_review", reviewReason: "unresolved_location", location: null }]);
    expect(incidents[0]!.publicationUrls).toHaveLength(2);
  });

  it("a later note that rules the crime out dismisses it, with no place needed", async () => {
    const pending = await pendingWithoutPlace({ crimeType: "homicidio", unconfirmedCause: true });
    llm.script("accidente", { incidents: [unplaced({ crimeType: "homicidio", ruledOut: true, locationText: "un campo" })] });
    llm.judgeSays("same");

    const incidents = await settle([await publish("accidente", "Fue un accidente.", "2026-12-02")]);

    expect(incidents).toMatchObject([{ id: pending.id, status: "dismissed", dismissalReason: "ruled_out" }]);
  });

  it.each(["unsure", "different"] as const)("when the model says %s, both stay apart and neither becomes a possible duplicate", async (verdict) => {
    const pending = await pendingWithoutPlace();
    llm.script("moreno", { incidents: [{ crimeType: "robo", title: "Robo en Moreno", locationText: "Moreno 3600", locationPrecision: "address" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    llm.judgeSays(verdict);

    const incidents = await settle([await publish("moreno", "Robo en moreno al 3600.", "2026-12-02")]);

    expect(Object.fromEntries(incidents.map((i) => [i.title, [i.status, i.reviewReason, i.possibleDuplicateOf]]))).toEqual({
      "Robo sin lugar": ["pending_review", "unresolved_location", null],
      "Robo en Moreno": ["confirmed", null, null],
    });
    expect(incidents.find((i) => i.id === pending.id)?.publicationUrls).toHaveLength(1);
    expect(llm.seen.judge).toHaveLength(1);
  });

  it("never asks about another type, another named town or a date out of the window", async () => {
    await pendingWithoutPlace();
    llm.script("hurto", { incidents: [{ crimeType: "hurto", locationText: "Moreno 3600", locationPrecision: "address" }] });
    llm.script("tomé", { incidents: [{ crimeType: "robo", locationText: "Luján 2500", localityHint: "Santo Tomé", locationPrecision: "address" }] });
    llm.script("semana", { incidents: [{ crimeType: "robo", locationText: "Moreno 3600", occurredOn: "2026-11-20", daysBeforePublication: null, locationPrecision: "address" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    georef.knows("Luján 2500", PLACES.santoTome);
    llm.judgeSays("same");

    await settle([await publish("hurto", "Un hurto."), await publish("tome", "Robo en Santo Tomé."), await publish("semana", "Otro de la semana pasada.")]);

    expect(llm.seen.judge).toEqual([]);
  });

  it("a report that names no town may follow up one anywhere, but asks about the three closest in date at most", async () => {
    for (const [slug, day] of [["a", "2026-11-29"], ["b", "2026-11-30"], ["c", "2026-12-01"], ["d", "2026-12-04"]] as const) {
      llm.script(`descampado ${slug}`, { incidents: [unplaced({ title: `Robo ${slug}`, localityHint: "Santo Tomé" })] });
      await settle([await publish(slug, `Robo en un descampado ${slug}.`, day)]);
    }
    llm.script("moreno", { incidents: [{ crimeType: "robo", title: "Robo en Moreno", locationText: "Moreno 3600", localityHint: null, locationPrecision: "address" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    llm.judgeSays("different");
    // The pending ones were compared with each other as they came in: only the last report's questions count.
    llm.seen.judge.length = 0;

    await settle([await publish("moreno", "Robo en moreno al 3600.", "2026-12-01")]);

    expect(llm.seen.judge.map(([a]) => a)).toEqual(["Robo c", "Robo b", "Robo a"]);
  });

  it("once the month's model budget is spent, it is left to a reviewer, apart", async () => {
    await pendingWithoutPlace();
    llm.script("moreno", { incidents: [{ crimeType: "robo", locationText: "Moreno 3600", locationPrecision: "address" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    llm.judgeSays("same");
    await pipeline.assessPublications([await publish("moreno", "Robo en moreno al 3600.")]);
    llm.costEachCall(25);
    await pipeline.assessPublications([await publish("caro", "Una nota que agota el presupuesto.")]);

    await pipeline.geocodeIncidents();
    await pipeline.deduplicateIncidents();

    expect((await pipeline.extractedIncidents()).map((i) => [i.status, i.reviewReason]).sort()).toEqual([
      ["confirmed", null],
      ["pending_review", "unresolved_location"],
    ]);
    expect(llm.seen.judge).toEqual([]);
  });
});

describe("the geocoding and deduplication stages in the job pipeline", () => {
  const http = fakeHttp();
  const llm = fakeLlm();
  const georef = fakeGeocoder();
  const pipeline = usePipeline({ http: http.client, llm: llm.stages, geocoders: [georef.geocoder] });

  it("given two feeds that report the same shooting, one Incident of Gran Santa Fe remains, with both Publications", async () => {
    const aire = { feed: "https://www.airedesantafe.com.ar/rss.xml", url: "https://www.airedesantafe.com.ar/policiales/balacera-n1" };
    const uno = { feed: "https://www.unosantafe.com.ar/rss.xml", url: "https://www.unosantafe.com.ar/policiales/balacera-n2" };
    for (const { feed, url } of [aire, uno]) {
      http.serve(feed, rss([{ url, title: "Balacera", publishedAt: "2026-12-02T10:00:00.000Z" }]));
      http.serve(url, "<article><p>Una balacera contra un frente en Barranquitas.</p></article>");
    }
    llm.script("balacera", { incidents: [{ crimeType: "balacera_sin_heridos", locationText: "Estrada 6200", locationPrecision: "address" }] });
    georef.knows("Estrada 6200", PLACES.downtownSantaFe);
    await pipeline.loadUrbanArea(GRAN_SANTA_FE);
    await pipeline.loadSources([
      { slug: "aire", name: "Aire", type: "portal", feeds: [{ kind: "rss", url: aire.feed, schedule: "0 * * * *" }] },
      { slug: "uno", name: "Uno", type: "portal", feeds: [{ kind: "rss", url: uno.feed, schedule: "0 * * * *" }] },
    ]);

    await pipeline.scanFeed(aire.feed);
    await pipeline.scanFeed(uno.feed);
    await pipeline.drainJobs();

    expect(await pipeline.extractedIncidents()).toMatchObject([
      { crimeType: "balacera_sin_heridos", status: "confirmed", urbanArea: "gran-santa-fe", publicationUrls: [aire.url, uno.url] },
    ]);
  });
});
