import { beforeEach, describe, expect, it } from "vitest";
import { anthropicModels, type LlmRequest } from "../src/incidents/index.ts";
import { ASSESS_PUBLICATION } from "../src/jobs.ts";
import { fakeHttp, rss } from "./fake-http.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";

const llm = fakeLlm();
const pipeline = usePipeline({ llm: llm.stages });

const BASE = "https://www.airedesantafe.com.ar/policiales";

/** Stores a Publication from Aire whose body is `body`, published at noon in Santa Fe on `day`. */
async function publish(slug: string, body: string, day = "2026-12-01") {
  const url = `${BASE}/${slug}`;
  await pipeline.storePublication({
    url,
    sourceSlug: "aire",
    title: slug,
    publishedAt: `${day}T15:00:00.000Z`,
    content: `<!doctype html><html><head><title>${slug}</title></head><body><article><h1>${slug}</h1><p>${body}</p></article></body></html>`,
  });
  return url;
}

beforeEach(async () => {
  llm.reset();
  await pipeline.loadSources([{ slug: "aire", name: "Aire de Santa Fe", type: "portal", feeds: [] }]);
});

describe("extract the Incidents a Publication supports", () => {
  it("a Publication with several crimes yields several Incidents, and one that is not a crime yields none", async () => {
    llm.script("tres entraderas", {
      incidents: [
        { crimeType: "entradera", locationText: "Javier de la Rosa al 400", locationPrecision: "address" },
        { crimeType: "entradera", locationText: "Regimiento 12 al 1500", locationPrecision: "address" },
        { crimeType: "entradera", locationText: "barrio Guadalupe", locationPrecision: "neighborhood" },
      ],
    });
    llm.script("muestra de arte", { discardReason: "not_crime" });
    const gang = await publish("banda-guadalupe", "Una banda hizo tres entraderas en Guadalupe.");
    const art = await publish("muestra", "Inauguran una muestra de arte en el Rosedal.");

    const result = await pipeline.assessPublications([gang, art]);

    expect(result).toEqual({
      assessed: [
        { url: gang, outcome: "extracted", incidents: 3 },
        { url: art, outcome: "discarded", discardReason: "not_crime" },
      ],
      deferred: [],
    });
    const incidents = await pipeline.extractedIncidents();
    expect(incidents.map((i) => [i.crimeType, i.locationText, i.publicationUrls])).toEqual(
      expect.arrayContaining([
        ["entradera", "Javier de la Rosa al 400", [gang]],
        ["entradera", "Regimiento 12 al 1500", [gang]],
        ["entradera", "barrio Guadalupe", [gang]],
      ]),
    );
    expect(incidents).toHaveLength(3);
  });

  it("a Publication the filter drops never reaches a model", async () => {
    llm.script("pronóstico", { passes: false });
    const weather = await publish("lluvias", "El pronóstico anuncia lluvias para el fin de semana.");

    const result = await pipeline.assessPublications([weather]);

    expect(result.assessed).toEqual([{ url: weather, outcome: "filtered_out" }]);
    expect(llm.seen.classify).toEqual([]);
    expect(llm.seen.extract).toEqual([]);
  });

  it("reads the note's body when the page's only <article> elements tease other notes, as in LT10", async () => {
    // Shaped as a real LT10 page: the menu's and the related notes' teasers are <article>s, the note itself is not.
    const content = `<header><h1>Lt 10</h1><article class="article-dropdown"><a href="/x">Otra nota</a>
      <p>Un robo en otro barrio.</p></article></header>
      <main id="content"><h2 class='title-post'>Violento hecho en barrio Zaspe</h2>
      <p>Dos personas en moto efectuaron varios disparos en Pasaje Mántaras al 2100.</p>
      <article class='article a-foto-titulo'><p>Un robo en otro barrio.</p></article></main>
      <footer><p>Radio y TV de la UNL</p></footer>`;
    llm.script("Un robo en otro barrio", { discardReason: "other" });
    llm.script("Pasaje Mántaras al 2100", { incidents: [{ crimeType: "herido_arma_fuego" }] });
    const url = `${BASE}/zaspe`;
    await pipeline.storePublication({ url, sourceSlug: "aire", title: "Violento hecho en barrio Zaspe", publishedAt: "2026-12-01T15:00:00.000Z", content });

    expect((await pipeline.assessPublications([url])).assessed).toEqual([{ url, outcome: "extracted", incidents: 1 }]);
  });

  it("a crime type outside taxonomy v1 is stored as otro, pending review", async () => {
    llm.script("estafa", { incidents: [{ crimeType: "cuento_del_tio" }] });
    const scam = await publish("estafa", "Una estafa a una jubilada en Candioti.");

    await pipeline.assessPublications([scam]);

    expect(await pipeline.extractedIncidents()).toMatchObject([
      { crimeType: "otro", status: "pending_review", reviewReason: "other_type" },
    ]);
  });

  it("a past crime told with no date waits for review, rather than taking the Publication's day; the rest keep theirs", async () => {
    llm.script("petitorio", {
      incidents: [
        { crimeType: "homicidio", title: "Tiempo atrás", daysBeforePublication: null, undatedPast: true },
        { crimeType: "homicidio", title: "Ayer no, tiempo atrás", daysBeforePublication: 0, undatedPast: true },
        { crimeType: "homicidio", title: "De 2020", occurredOn: "2020-02-11", daysBeforePublication: null, undatedPast: true },
        { crimeType: "robo", title: "Reciente", daysBeforePublication: null },
      ],
    });

    await pipeline.assessPublications([await publish("petitorio", "Los vecinos firman un petitorio.")]);

    const incidents = await pipeline.extractedIncidents();
    expect(Object.fromEntries(incidents.map((i) => [i.title, [i.status, i.reviewReason, i.occurredOn, i.occurredOnApproximate]]))).toEqual({
      "Tiempo atrás": ["pending_review", "unknown_date", "2026-12-01", true],
      "Ayer no, tiempo atrás": ["pending_review", "unknown_date", "2026-12-01", true],
      "De 2020": ["confirmed", null, "2020-02-11", false],
      Reciente: ["confirmed", null, "2026-12-01", true],
    });
  });

  it("applies taxonomy v1's rules: bullet wounds, búnkers, domestic exclusion by type and unconfirmed deaths", async () => {
    llm.script("le dispararon", { incidents: [{ crimeType: "robo_con_arma", gunshotWound: true, locationText: "robo" }] });
    llm.script("derribaron", { incidents: [{ crimeType: "otro", drugSalePoint: true, locationText: "búnker" }] });
    llm.script("expareja", {
      incidents: [
        { crimeType: "lesiones", domestic: true, locationText: "golpes" },
        { crimeType: "secuestro", domestic: true, locationText: "privación" },
      ],
    });
    llm.script("hallaron muerta", { incidents: [{ crimeType: "homicidio", unconfirmedCause: true, locationText: "muerte" }] });
    const urls = [
      await publish("robo-baleado", "Le dispararon a un repartidor para robarle la moto."),
      await publish("bunker", "Derribaron un búnker en barrio Santa Rosa de Lima."),
      await publish("expareja", "Golpeó a su expareja y la mantuvo encerrada."),
      await publish("muerta", "Hallaron muerta a una mujer en su casa."),
    ];

    await pipeline.assessPublications(urls);

    const incidents = await pipeline.extractedIncidents();
    expect(Object.fromEntries(incidents.map((i) => [i.locationText, [i.crimeType, i.status, i.reviewReason]]))).toEqual({
      robo: ["herido_arma_fuego", "confirmed", null],
      búnker: ["venta_estupefacientes", "confirmed", null],
      privación: ["secuestro", "confirmed", null],
      muerte: ["homicidio", "pending_review", "unconfirmed_cause"],
    });
  });

  it("a killing at a búnker stays a homicide: the drug-sale-point rule only retypes lesser crimes", async () => {
    llm.script("búnker", { incidents: [{ crimeType: "homicidio", drugSalePoint: true }] });
    const url = await publish("bunker-homicidio", "Mataron a un hombre en la puerta de un búnker.");

    await pipeline.assessPublications([url]);

    expect(await pipeline.extractedIncidents()).toMatchObject([{ crimeType: "homicidio" }]);
  });

  it("someone shot dead stays a homicide: the bullet-wound rule only overrides lesser crimes", async () => {
    llm.script("lo mataron de un tiro", { incidents: [{ crimeType: "homicidio", gunshotWound: true }] });
    const url = await publish("homicidio", "Lo mataron de un tiro en Barranquitas.");

    await pipeline.assessPublications([url]);

    expect(await pipeline.extractedIncidents()).toMatchObject([{ crimeType: "homicidio" }]);
  });

  it("a Publication the model cannot answer for is marked failed, and the rest of the batch goes on", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    llm.script("ilegible", { incidents: [{}], extractionFails: "refusal" });
    const theft = await publish("arrebato", "Un arrebato en el centro.");
    const unreadable = await publish("ilegible", "Un robo ilegible.");

    const result = await pipeline.assessPublications([theft, unreadable]);

    expect(result.assessed).toEqual([
      { url: theft, outcome: "extracted", incidents: 1 },
      { url: unreadable, outcome: "failed", failure: "refusal" },
    ]);
    // Both extraction calls were paid for, including the refused one; a sweep does not retry it.
    expect((await pipeline.spendByStage()).find((s) => s.stage === "extract")).toMatchObject({ calls: 2 });
    expect((await pipeline.assessPending()).assessed).toEqual([]);
  });

  it("a provider outage fails the run but still records what the calls already made cost", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    llm.script("caída", { outage: true });
    const theft = await publish("arrebato", "Un arrebato en el centro.");
    const outage = await publish("caida", "Otro robo, durante la caída.");

    await expect(pipeline.assessPublications([theft, outage])).rejects.toThrow(/outage/);

    expect((await pipeline.spendByStage()).find((s) => s.stage === "classify")).toMatchObject({ calls: 1 });
    // Neither was concluded: once the provider is back, the sweep assesses both.
    llm.reset();
    expect((await pipeline.assessPending()).assessed.map((a) => a.url).sort()).toEqual([theft, outage].sort());
  });

  it("a Publication whose only crimes the taxonomy excludes is discarded", async () => {
    llm.script("su pareja", { incidents: [{ crimeType: "amenazas", domestic: true }] });
    const threats = await publish("amenazas", "Amenazó a su pareja con un cuchillo.");

    const result = await pipeline.assessPublications([threats]);

    expect(result.assessed).toEqual([{ url: threats, outcome: "discarded", discardReason: "excluded_by_taxonomy" }]);
    expect(await pipeline.extractedIncidents()).toEqual([]);
  });

  it("resolves relative dates against the Publication's day and, without a date, uses that day marked approximate", async () => {
    llm.script("anoche", {
      incidents: [
        { locationText: "anoche", occurredOn: null, daysBeforePublication: 1 },
        { locationText: "el martes", occurredOn: "2026-11-24", daysBeforePublication: null },
        { locationText: "sin fecha", occurredOn: null, daysBeforePublication: null },
        { locationText: "fecha futura", occurredOn: "2026-12-25", daysBeforePublication: null },
      ],
    });
    // 23:30 in Santa Fe on November 30 is already December 1 in UTC: the Publication's day is Santa Fe's.
    const url = `${BASE}/anoche`;
    await pipeline.storePublication({
      url,
      sourceSlug: "aire",
      publishedAt: "2026-12-01T02:30:00.000Z",
      content: "<article><p>Anoche robaron en Candioti, y el martes también.</p></article>",
    });

    await pipeline.assessPublications([url]);

    const incidents = await pipeline.extractedIncidents();
    expect(Object.fromEntries(incidents.map((i) => [i.locationText, [i.occurredOn, i.occurredOnApproximate]]))).toEqual({
      anoche: ["2026-11-29", false],
      "el martes": ["2026-11-24", false],
      "sin fecha": ["2026-11-30", true],
      "fecha futura": ["2026-11-30", true],
    });
  });

  it("keeps each Incident's place, neutral title, vehicle and provenance", async () => {
    llm.script("motochorros", {
      incidents: [
        {
          crimeType: "robo_vehiculo",
          vehicle: "motorcycle",
          title: "Le robaron la moto a un joven de 19 años en Guadalupe",
          locationText: "Javier de la Rosa y Regimiento 12",
          localityHint: "Santa Fe",
          neighborhood: "Guadalupe",
          locationPrecision: "intersection",
        },
      ],
    });
    const url = await publish("moto", "Motochorros le robaron la moto en Guadalupe.");

    await pipeline.assessPublications([url]);

    expect(await pipeline.extractedIncidents()).toEqual([
      {
        id: expect.any(String),
        crimeType: "robo_vehiculo",
        occurredOn: "2026-12-01",
        occurredOnApproximate: false,
        locationText: "Javier de la Rosa y Regimiento 12",
        localityHint: "Santa Fe",
        neighborhood: "Guadalupe",
        locationPrecision: "intersection",
        title: "Le robaron la moto a un joven en Guadalupe",
        vehicle: "motorcycle",
        status: "confirmed",
        reviewReason: null,
        dismissalReason: null,
        provenance: { filter: "fake-filter", classifier: "fake/classifier", extractor: "fake/extractor@test-v1" },
        publicationUrls: [url],
        // Not geocoded yet: that is the next stage's job.
        location: null,
        geocodedPrecision: null,
        urbanArea: null,
        possibleDuplicateOf: null,
      },
    ]);
  });

  it("the sweep leaves a Publication to the job about to assess it, so it is not paid for twice", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    const queued = await publish("arrebato-1", "Un arrebato en el centro.");
    const forgotten = await publish("arrebato-2", "Otro arrebato en el centro.");
    // Its job waits, as one does behind a busy queue.
    await pipeline.jobs.send(ASSESS_PUBLICATION, { url: queued }, { startAfter: 3600 });

    const result = await pipeline.assessPending();

    expect(result.assessed.map((a) => a.url)).toEqual([forgotten]);
    expect(llm.seen.classify).toEqual([forgotten]);
  });

  it("assessing a Publication again changes nothing and calls no model", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    const url = await publish("arrebato", "Un arrebato en el centro.");
    await pipeline.assessPublications([url]);
    llm.reset();

    const again = await pipeline.assessPublications([url]);

    expect(again).toEqual({ assessed: [], deferred: [] });
    expect(llm.seen.filter).toEqual([]);
    expect(await pipeline.extractedIncidents()).toHaveLength(1);
  });

});

describe("spend on models", () => {
  it("records what each stage spent, per model", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    llm.script("muestra", { discardReason: "not_crime" });
    const theft = await publish("arrebato", "Un arrebato en el centro.");
    const art = await publish("muestra", "Una muestra en el Rosedal.");

    await pipeline.assessPublications([theft, art]);

    expect(await pipeline.spendByStage()).toEqual([
      { budget: "monthly", stage: "classify", model: "fake/classifier", calls: 2, inputTokens: 2000, outputTokens: 200, costUsd: 0.002 },
      { budget: "monthly", stage: "extract", model: "fake/extractor", calls: 1, inputTokens: 1000, outputTokens: 100, costUsd: 0.001 },
    ]);
  });

  it("stops at the monthly ceiling of 20 USD: what still needs a model waits, untouched, for next month", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    llm.costEachCall(20);
    const first = await publish("arrebato-1", "Un arrebato en el centro.");
    const second = await publish("arrebato-2", "Otro arrebato en el centro.");

    // Classifying the first one spends the whole month's budget, so its extraction waits.
    const result = await pipeline.assessPublications([first]);
    const later = await pipeline.assessPublications([second]);

    expect(result).toEqual({ assessed: [], deferred: [first] });
    expect(later).toEqual({ assessed: [], deferred: [second] });
    expect(llm.seen.extract).toEqual([]);
    expect(llm.seen.classify).toEqual([first]);
    expect(await pipeline.extractedIncidents()).toEqual([]);
  });
});

describe("the monthly ceiling resets with the month", () => {
  const llm = fakeLlm();
  let today = new Date("2026-12-15T12:00:00Z");
  const pipeline = usePipeline({ llm: llm.stages, now: () => today });

  it("deferred Publications are assessed once a new month starts", async () => {
    await pipeline.loadSources([{ slug: "aire", name: "Aire de Santa Fe", type: "portal", feeds: [] }]);
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    llm.costEachCall(25);
    await pipeline.storePublication({ url: `${BASE}/a`, sourceSlug: "aire", content: "<p>Un arrebato.</p>" });
    await pipeline.storePublication({ url: `${BASE}/b`, sourceSlug: "aire", content: "<p>Otro arrebato.</p>" });
    expect((await pipeline.assessPending()).deferred).toHaveLength(2);

    today = new Date("2027-01-02T12:00:00Z");
    llm.costEachCall(0.001);
    const nextMonth = await pipeline.assessPending();

    expect(nextMonth.assessed.map((a) => a.outcome)).toEqual(["extracted", "extracted"]);
  });
});

describe("the month of the budget is Santa Fe's", () => {
  const llm = fakeLlm();
  let now = new Date("2026-11-30T22:00:00Z");
  const pipeline = usePipeline({ llm: llm.stages, now: () => now });

  it("spend at 22:00 on November 30 in Santa Fe, already December in UTC, still counts for November", async () => {
    await pipeline.loadSources([{ slug: "aire", name: "Aire de Santa Fe", type: "portal", feeds: [] }]);
    llm.script("arrebato", { incidents: [{ crimeType: "robo" }] });
    llm.costEachCall(25);
    const url = await publish("arrebato", "Un arrebato en el centro.");
    // 19:00 on November 30 in Santa Fe: classifying spends November's budget.
    expect((await pipeline.assessPending()).deferred).toEqual([url]);
    llm.costEachCall(0.001);

    now = new Date("2026-12-01T01:00:00Z"); // 22:00 on November 30 in Santa Fe
    expect((await pipeline.assessPending()).deferred).toEqual([url]);

    now = new Date("2026-12-01T03:30:00Z"); // 00:30 on December 1 in Santa Fe
    expect((await pipeline.assessPending()).assessed).toEqual([{ url, outcome: "extracted", incidents: 1 }]);
  });
});

describe("a request the model's API rejects", () => {
  const llm = fakeLlm();
  const answer = (reportsIncident: boolean) => ({
    content: [{ type: "text", text: JSON.stringify({ reportsIncident, discardReason: reportsIncident ? null : "not_crime" }) }],
    stop_reason: "end_turn",
    usage: { input_tokens: 1000, output_tokens: 10 },
  });
  // Anthropic's classifier over a fake API that rejects, as invalid, the request carrying one Publication.
  const transport = async ({ body }: LlmRequest) =>
    JSON.stringify(body).includes("ilegible")
      ? { status: 400, body: '{"type":"error","error":{"type":"invalid_request_error","message":"bad input"}}' }
      : { status: 200, body: JSON.stringify(answer(false)) };
  const classifier = anthropicModels({ model: "claude-haiku-5-5", transport, apiKey: () => "test-key" }).classifier();
  const pipeline = usePipeline({ llm: { ...llm.stages, classifier } });

  it("marks only that Publication failed: the others go on and the calls paid for are kept", async () => {
    await pipeline.loadSources([{ slug: "aire", name: "Aire de Santa Fe", type: "portal", feeds: [] }]);
    const unreadable = await publish("ilegible", "Un texto ilegible.");
    const art = await publish("muestra", "Una muestra en el Rosedal.");

    const result = await pipeline.assessPublications([unreadable, art]);

    expect(result.assessed).toEqual([
      { url: unreadable, outcome: "failed", failure: expect.stringMatching(/answered 400/) },
      { url: art, outcome: "discarded", discardReason: "not_crime" },
    ]);
    expect(await pipeline.spendByStage()).toMatchObject([{ stage: "classify", calls: 1 }]);
    // Failed for good: the sweep does not pay for it again.
    expect((await pipeline.assessPending()).assessed).toEqual([]);
  });
});

describe("the assessment stage in the job pipeline", () => {
  const http = fakeHttp();
  const llm = fakeLlm();
  const pipeline = usePipeline({ http: http.client, llm: llm.stages });

  it("each Publication a scan stores is assessed by its own job", async () => {
    const feed = `${BASE}/rss.xml`;
    const note = { url: `${BASE}/balacera-n1`, title: "Balacera en Barranquitas", publishedAt: "2026-12-02T10:00:00.000Z" };
    http.serve(feed, rss([note]));
    http.serve(note.url, "<article><p>Una balacera contra un frente en Barranquitas.</p></article>");
    llm.script("balacera", { incidents: [{ crimeType: "balacera_sin_heridos", locationText: "Barranquitas" }] });
    await pipeline.loadSources([
      { slug: "aire", name: "Aire de Santa Fe", type: "portal", feeds: [{ kind: "rss", url: feed, schedule: "0 * * * *" }] },
    ]);

    await pipeline.scanFeed(feed);
    await pipeline.drainJobs();

    expect(await pipeline.extractedIncidents()).toMatchObject([
      { crimeType: "balacera_sin_heridos", locationText: "Barranquitas", publicationUrls: [note.url] },
    ]);
  });
});
