import { describe, expect, it } from "vitest";
import {
  anthropicModels,
  type BatchJournal,
  type DedupIncident,
  extractorFrom,
  filterFrom,
  googleModels,
  llmStagesFromEnv,
  type LlmRequest,
  type LlmResponse,
  LlmStageError,
  openAiDecisions,
  type PublicationText,
  typeSafeJev,
} from "../../src/incidents/index.ts";

/** In-memory provider API: answers each request with the next scripted response and records the requests. */
function fakeTransport(...responses: (unknown | ((request: LlmRequest) => unknown))[]) {
  const requests: LlmRequest[] = [];
  const transport = async (request: LlmRequest): Promise<LlmResponse> => {
    requests.push(request);
    const next = responses.shift();
    const body = typeof next === "function" ? next(request) : next;
    if (body && typeof body === "object" && "__status" in body) return { status: Number(body.__status), body: "" };
    return { status: 200, body: typeof body === "string" ? body : JSON.stringify(body) };
  };
  return { transport, requests };
}

const key = () => "test-key";

const robbery: PublicationText = {
  url: "https://www.unosantafe.com.ar/policiales/robo-n1.html",
  title: "Robo en Candioti",
  text: "Robo en Candioti\n\nAnoche asaltaron un kiosco en Bv. Gálvez al 1200.",
  publishedOn: "2026-12-01",
};

const extraction = {
  discardReason: null,
  incidents: [
    {
      crimeType: "robo_con_arma",
      occurredOn: null,
      daysBeforePublication: 1,
      dateApproximate: false,
      locationText: "Bv. Gálvez al 1200",
      localityHint: "Santa Fe",
      neighborhood: "Candioti",
      locationPrecision: "address",
      title: "Asalto a un kiosco",
      vehicle: null,
      gunshotWound: false,
      domestic: false,
      drugSalePoint: false,
      unconfirmedCause: false,
      ruledOut: false,
    },
  ],
};

const claudeMessage = (answer: unknown, usage = { input_tokens: 2000, output_tokens: 300 }) => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  content: [{ type: "text", text: JSON.stringify(answer) }],
  stop_reason: "end_turn",
  usage,
});

describe("Anthropic adapter contract", () => {
  it("asks the Messages API for structured output against the extraction schema and prices the call", async () => {
    const api = fakeTransport(claudeMessage(extraction, { input_tokens: 1500, output_tokens: 300, cache_read_input_tokens: 500 } as never));
    const extractor = anthropicModels({ model: "claude-sonnet-5-5", transport: api.transport, apiKey: key }).extractor();

    const { answers, usage } = await extractor.extract([robbery]);

    const [request] = api.requests;
    expect(request).toMatchObject({
      method: "POST",
      url: "https://api.anthropic.com/v1/messages",
      headers: { "x-api-key": "test-key", "anthropic-version": "2026-10-21" },
      body: { model: "claude-sonnet-5-5", output_config: { format: { type: "json_schema" } } },
    });
    const body = request!.body as { messages: { content: string }[]; output_config: { format: { schema: unknown } } };
    expect(body.messages[0]!.content).toContain("Publication date: 2026-12-01");
    expect(JSON.stringify(body.output_config.format.schema)).toContain('"enum":["homicidio"');
    expect(answers).toEqual([{ discardReason: null, incidents: [expect.objectContaining({ crimeType: "robo_con_arma", daysBeforePublication: 1 })] }]);
    // 2000 input tokens (cache reads counted as input) at $2/M and 300 output at $10/M.
    expect(usage).toEqual([{ model: "claude-sonnet-5-5", inputTokens: 2000, outputTokens: 300, costUsd: 0.007 }]);
    expect(extractor.name).toBe("anthropic/claude-sonnet-5-5@extract-v2");
  });

  it("reports a refusal as that Publication's failure instead of reading it as an answer, and still bills it", async () => {
    const api = fakeTransport({ ...claudeMessage({}), stop_reason: "refusal", content: [] });
    const classifier = anthropicModels({ model: "claude-haiku-5-5", transport: api.transport, apiKey: key }).classifier();

    const { answers, usage } = await classifier.classify([robbery]);

    expect(answers).toEqual([{ kind: "failed", reason: expect.stringMatching(/refusal/) }]);
    expect(usage).toHaveLength(1);
  });

  it("reports a request the API rejects as invalid as that Publication's failure, keeping the others", async () => {
    const other = { ...robbery, url: "https://www.unosantafe.com.ar/policiales/muestra-n2.html" };
    const transport = async ({ body }: LlmRequest): Promise<LlmResponse> =>
      JSON.stringify(body).includes(robbery.url)
        ? { status: 400, body: '{"type":"error","error":{"type":"invalid_request_error"}}' }
        : { status: 200, body: JSON.stringify(claudeMessage({ reportsIncident: true, discardReason: null })) };
    const classifier = anthropicModels({ model: "claude-haiku-5-5", transport, apiKey: key }).classifier();

    const { answers, usage } = await classifier.classify([robbery, other]);

    expect(answers).toEqual([{ kind: "failed", reason: expect.stringMatching(/answered 400/) }, { reportsIncident: true }]);
    expect(usage).toHaveLength(1);
  });

  it("an API error fails the stage, carrying what the calls that went through cost", async () => {
    const calls = { n: 0 };
    const transport = async (): Promise<LlmResponse> =>
      ++calls.n === 1
        ? { status: 200, body: JSON.stringify(claudeMessage({ reportsIncident: true, discardReason: null })) }
        : { status: 401, body: '{"type":"error","error":{"type":"authentication_error"}}' };
    const classifier = anthropicModels({ model: "claude-haiku-5-5", transport, apiKey: key, concurrency: 1 }).classifier();

    const failure = await classifier.classify([robbery, robbery]).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(LlmStageError);
    expect((failure as LlmStageError).usage).toHaveLength(1);
  });

  it("in batch mode sends one Message Batch, waits for it and matches results by id at half price", async () => {
    const other = { ...robbery, url: "https://www.unosantafe.com.ar/policiales/muestra-n2.html", text: "Una muestra de arte." };
    const results = [
      { custom_id: "p1", result: { type: "succeeded", message: claudeMessage({ reportsIncident: false, discardReason: "not_crime" }) } },
      { custom_id: "p0", result: { type: "succeeded", message: claudeMessage({ reportsIncident: true, discardReason: null }) } },
    ]
      .map((line) => JSON.stringify(line))
      .join("\n");
    const api = fakeTransport(
      { id: "msgbatch_1", processing_status: "in_progress", results_url: null },
      { id: "msgbatch_1", processing_status: "ended", results_url: "https://api.anthropic.com/v1/messages/batches/msgbatch_1/results" },
      results,
    );
    const classifier = anthropicModels({
      model: "claude-haiku-5-5",
      transport: api.transport,
      apiKey: key,
      batch: true,
      pollIntervalMs: 0,
    }).classifier();

    const { answers, usage } = await classifier.classify([robbery, other]);

    expect(api.requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      "POST https://api.anthropic.com/v1/messages/batches",
      "GET https://api.anthropic.com/v1/messages/batches/msgbatch_1",
      "GET https://api.anthropic.com/v1/messages/batches/msgbatch_1/results",
    ]);
    expect((api.requests[0]!.body as { requests: unknown[] }).requests).toHaveLength(2);
    expect(answers).toEqual([{ reportsIncident: true }, { reportsIncident: false, discardReason: "not_crime" }]);
    // 2000 input at $0.10/M and 300 output at $0.50/M, halved.
    expect(usage.map((u) => u.costUsd)).toEqual([0.000175, 0.000175]);
  });
});

describe("Message Batches that do not go smoothly", () => {
  const other = { ...robbery, url: "https://www.unosantafe.com.ar/policiales/muestra-n2.html", text: "Una muestra de arte." };
  const ended = { id: "msgbatch_1", processing_status: "ended", results_url: null };
  const line = (custom_id: string, result: unknown) => JSON.stringify({ custom_id, result });
  const succeeded = { type: "succeeded", message: claudeMessage({ reportsIncident: true, discardReason: null }) };
  const classifierOver = (transport: ReturnType<typeof fakeTransport>["transport"]) =>
    anthropicModels({ model: "claude-haiku-5-5", transport, apiKey: key, batch: true, pollIntervalMs: 0 }).classifier();
  const networkDown = () => {
    throw new TypeError("fetch failed");
  };

  it("keeps waiting for a batch already paid for when the network fails while polling or reading its results", async () => {
    const api = fakeTransport(
      { id: "msgbatch_1", processing_status: "in_progress", results_url: null },
      networkDown,
      ended,
      networkDown,
      line("p0", succeeded),
    );

    const { answers } = await classifierOver(api.transport).classify([robbery]);

    expect(answers).toEqual([{ reportsIncident: true }]);
    expect(api.requests.filter((r) => r.method === "POST")).toHaveLength(1);
  });

  it("marks failed only the request the API rejects as invalid", async () => {
    const invalid = { type: "errored", error: { type: "error", error: { type: "invalid_request_error", message: "prompt is too long" } } };
    const api = fakeTransport(ended, [line("p0", succeeded), line("p1", invalid)].join("\n"));

    const { answers, usage } = await classifierOver(api.transport).classify([robbery, other]);

    expect(answers).toEqual([{ reportsIncident: true }, { kind: "failed", reason: expect.stringContaining("prompt is too long") }]);
    expect(usage).toHaveLength(1);
  });

  it("sends again, in a new batch, only the requests that expired, keeping the answers already paid for", async () => {
    const api = fakeTransport(ended, [line("p0", succeeded), line("p1", { type: "expired" })].join("\n"), ended, line("p0", succeeded));

    const { answers, usage } = await classifierOver(api.transport).classify([robbery, other]);

    expect(answers).toEqual([{ reportsIncident: true }, { reportsIncident: true }]);
    expect(usage).toHaveLength(2);
    const resent = api.requests.filter((r) => r.method === "POST")[1]!.body as { requests: unknown[] };
    expect(resent.requests).toHaveLength(1);
    expect(JSON.stringify(resent)).toContain("Una muestra de arte.");
  });

  it("gives up on requests that keep expiring, reporting what the others cost", async () => {
    const results = [line("p0", succeeded), line("p1", { type: "expired" })].join("\n");
    const expired = line("p0", { type: "expired" });
    const api = fakeTransport(ended, results, ended, expired, ended, expired);

    const error = await classifierOver(api.transport).classify([robbery, other]).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(LlmStageError);
    expect((error as LlmStageError).usage).toHaveLength(1);
  });
});

describe("an interrupted Message Batch", () => {
  const ended = { id: "msgbatch_1", processing_status: "ended", results_url: null };
  const other = { ...robbery, url: "https://www.unosantafe.com.ar/policiales/muestra-n2.html", text: "Una muestra de arte." };
  const succeeded = { type: "succeeded", message: claudeMessage({ reportsIncident: true, discardReason: null }) };
  const line = (custom_id: string, result: unknown) => JSON.stringify({ custom_id, result });

  /** A journal that lives across adapters, as the database does across processes. */
  function memoryJournal(): BatchJournal {
    const batches = new Map<string, { batchId: string; billed: boolean }>();
    return {
      find: async (requests) => {
        const batch = batches.get(requests);
        return batch && { ...batch };
      },
      save: async (requests, batchId) => void batches.set(requests, { batchId, billed: false }),
      markBilled: async (requests) => void (batches.get(requests)!.billed = true),
      forget: async (requests) => void batches.delete(requests),
    };
  }
  const classifierOver = (transport: ReturnType<typeof fakeTransport>["transport"], journal: BatchJournal) =>
    anthropicModels({ model: "claude-haiku-5-5", transport, apiKey: key, batch: true, pollIntervalMs: 0, journal }).classifier();

  it("is taken up again by the next run instead of being sent and paid for twice", async () => {
    const journal = memoryJournal();
    const dying = fakeTransport({ id: "msgbatch_1", processing_status: "in_progress", results_url: null }, () => ({ __status: 401 }));
    await expect(classifierOver(dying.transport, journal).classify([robbery])).rejects.toThrow(LlmStageError);

    const api = fakeTransport(ended, line("p0", succeeded));
    const { answers, usage } = await classifierOver(api.transport, journal).classify([robbery]);

    expect(api.requests.map((r) => r.method)).toEqual(["GET", "GET"]);
    expect(answers).toEqual([{ reportsIncident: true }]);
    expect(usage).toHaveLength(1);
  });

  it("after giving up on a request, the next run reuses the answers already paid for, without billing them again", async () => {
    const journal = memoryJournal();
    const results = [line("p0", succeeded), line("p1", { type: "expired" })].join("\n");
    const expired = line("p0", { type: "expired" });
    const failing = fakeTransport(ended, results, { ...ended, id: "msgbatch_2" }, expired, { ...ended, id: "msgbatch_3" }, expired);
    await expect(classifierOver(failing.transport, journal).classify([robbery, other])).rejects.toThrow(LlmStageError);

    const api = fakeTransport(ended, results, { ...ended, id: "msgbatch_4" }, line("p0", succeeded));
    const { answers, usage } = await classifierOver(api.transport, journal).classify([robbery, other]);

    expect(answers).toEqual([{ reportsIncident: true }, { reportsIncident: true }]);
    // Only the request that had never succeeded is sent, and billed.
    expect(api.requests.filter((r) => r.method === "POST")).toHaveLength(1);
    expect(usage).toHaveLength(1);
  });
});

it("bills what Claude writes to its prompt cache at its surcharge", async () => {
  const usage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1_000_000 };
  const api = fakeTransport(claudeMessage({ reportsIncident: true, discardReason: null }, usage as never));

  const result = await anthropicModels({ model: "claude-haiku-5-5", transport: api.transport, apiKey: key }).classifier().classify([robbery]);

  // 1M tokens at $0.10/M, times 1.25.
  expect(result.usage[0]!.costUsd).toBeCloseTo(0.125, 10);
});

describe("the most a call can cost", () => {
  it("covers a call that writes up to its token limit, at half price in a batch", () => {
    const sonnet = (batch: boolean) =>
      anthropicModels({ model: "claude-sonnet-5-5", transport: fakeTransport().transport, apiKey: key, batch }).extractor();

    // 16,000 output tokens at $10/M are $0.16; the input adds a few cents at most.
    expect(sonnet(false).maxCostUsd(robbery)).toBeGreaterThan(0.16);
    expect(sonnet(false).maxCostUsd(robbery)).toBeLessThan(0.2);
    expect(sonnet(true).maxCostUsd(robbery)).toBeCloseTo(sonnet(false).maxCostUsd(robbery) / 2, 10);
  });

  it("grows with the note's length, and the keyword filter is free", () => {
    const jev = filterFrom("jev");

    expect(jev.maxCostUsd({ ...robbery, text: "robo ".repeat(100_000) })).toBeGreaterThan(jev.maxCostUsd(robbery));
    expect(filterFrom("keyword").maxCostUsd(robbery)).toBe(0);
  });
});

describe("duplicate judge contract", () => {
  const incident = (id: string, title: string): DedupIncident => ({
    id,
    crimeType: "robo",
    occurredOn: "2026-12-01",
    occurredOnApproximate: false,
    locationText: "Moreno al 3600",
    neighborhood: "Sur",
    localityHint: "Santa Fe",
    title,
    location: { longitude: -60.7, latitude: -31.633 },
    geocodedPrecision: "address",
    urbanArea: "gran-santa-fe",
    geocoder: "georef",
    status: "confirmed",
    reviewReason: null,
    dismissalReason: null,
    possibleDuplicateOf: null,
  });

  it("asks Claude about both Incidents and how far apart they are, and reads its verdict", async () => {
    const api = fakeTransport(claudeMessage({ verdict: "same" }), claudeMessage({ verdict: "maybe" }));
    const judge = anthropicModels({ model: "claude-haiku-5-5", transport: api.transport, apiKey: key }).judge();
    const question = { a: incident("a", "Arrebato a una mujer"), b: incident("b", "Le robaron la cartera"), distanceMeters: 612.4 };

    const { answers, usage } = await judge.judge([question, question]);

    expect(judge.name).toBe("anthropic/claude-haiku-5-5@dedup-v2");
    expect(answers).toEqual([{ verdict: "same" }, { verdict: "unsure" }]);
    expect(usage).toHaveLength(2);
    const prompt = JSON.stringify((api.requests[0]!.body as { messages: unknown }).messages);
    expect(prompt).toContain("Arrebato a una mujer");
    expect(prompt).toContain("Le robaron la cartera");
    expect(prompt).toContain("612 m apart");
  });

  it("tells Claude when no distance is known, because one of them has no place", async () => {
    const api = fakeTransport(claudeMessage({ verdict: "different" }));
    const judge = anthropicModels({ model: "claude-haiku-5-5", transport: api.transport, apiKey: key }).judge();

    await judge.judge([{ a: { ...incident("a", "Robo sin lugar"), location: null }, b: incident("b", "Robo en Moreno"), distanceMeters: null }]);

    const prompt = JSON.stringify((api.requests[0]!.body as { messages: unknown }).messages);
    expect(prompt).toContain("could not be geocoded: no distance is known");
    expect(prompt).not.toContain("m apart");
  });

  it("is chosen with LLM_DEDUPLICATOR, Claude Haiku by default", () => {
    expect(llmStagesFromEnv({}).judge.name).toBe("anthropic/claude-haiku-5-5@dedup-v2");
    expect(llmStagesFromEnv({ LLM_DEDUPLICATOR: "google:gemini-2.5-flash-lite" }).judge.name).toBe("google/gemini-2.5-flash-lite@dedup-v2");
    expect(() => llmStagesFromEnv({ LLM_DEDUPLICATOR: "jev" })).toThrow(/cannot act as the judge/);
  });
});

describe("Google adapter contract", () => {
  it("asks generateContent for JSON against the schema and bills thinking as output", async () => {
    const api = fakeTransport({
      candidates: [{ content: { parts: [{ text: JSON.stringify(extraction) }], role: "model" }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 300 },
    });
    const extractor = googleModels({ model: "gemini-2.5-flash-lite", transport: api.transport, apiKey: key }).extractor();

    const { answers, usage } = await extractor.extract([robbery]);

    expect(api.requests[0]).toMatchObject({
      url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent",
      headers: { "x-goog-api-key": "test-key" },
      body: { generationConfig: { responseMimeType: "application/json" } },
    });
    expect(answers[0]).toMatchObject({ incidents: [expect.objectContaining({ crimeType: "robo_con_arma" })] });
    // 1000 input at $0.10/M and 500 output at $0.40/M.
    expect(usage).toEqual([{ model: "gemini-2.5-flash-lite", inputTokens: 1000, outputTokens: 500, costUsd: 0.0003 }]);
  });
});

describe("OpenAI Decisions adapter contract", () => {
  const decision = (answer: unknown) => ({
    answers: [answer],
    model: "gpt-6-luna",
    usage: { input_tokens: 1000, output_tokens: 10, total_tokens: 1010 },
  });

  it("filters with a predicate and passes even unlikely Publications above the low threshold", async () => {
    const api = fakeTransport(
      decision({ type: "predicate", name: "crime", probability: 0.2 }),
      decision({ type: "predicate", name: "crime", probability: 0.05 }),
    );
    const filter = openAiDecisions({ transport: api.transport, apiKey: key }).filter();

    const { answers } = await filter.filter([robbery, robbery]);

    expect(api.requests[0]).toMatchObject({
      url: "https://api.openai.com/v1/decisions",
      headers: { authorization: "Bearer test-key" },
      body: { model: "gpt-6-luna", questions: [{ type: "predicate", name: "crime" }] },
    });
    expect(answers).toEqual([{ passes: true }, { passes: false }]);
  });

  it("classifies with a choice among reporting an Incident and each discard reason", async () => {
    const api = fakeTransport(decision({ type: "choice", name: "crime", choice: "road_accident", confidence: 0.9 }));
    const classifier = openAiDecisions({ transport: api.transport, apiKey: key }).classifier();

    const { answers } = await classifier.classify([robbery]);

    const question = (api.requests[0]!.body as { questions: { choices: { value: string }[] }[] }).questions[0]!;
    expect(question.choices.map((c) => c.value)).toEqual(expect.arrayContaining(["incident", "not_crime", "road_accident"]));
    expect(answers).toEqual([{ reportsIncident: false, discardReason: "road_accident" }]);
  });

  it("cannot act as the extractor", () => {
    expect(() => extractorFrom("openai-decisions")).toThrow(/cannot act as the extractor/);
  });
});

describe("TypeSafe Jev adapter contract", () => {
  it("filters with a noul question and classifies with a choice, billing input only", async () => {
    const api = fakeTransport(
      { model: "jev-latest", answers: { crime: { type: "noul", noul: 0.98 } }, usage: { input_tokens: 1000, output_tokens: 12 } },
      {
        model: "jev-latest",
        answers: { crime: { type: "choice", choice: "incident", confidence: 0.9, probabilities: {} } },
        usage: { input_tokens: 1000, output_tokens: 12 },
      },
    );
    const jev = typeSafeJev({ transport: api.transport, apiKey: key });

    const filtered = await jev.filter().filter([robbery]);
    const classified = await jev.classifier().classify([robbery]);

    expect(api.requests[0]).toMatchObject({
      url: "https://api.typesafe.ai/v1/systemone",
      body: { model: "jev-latest", questions: { crime: { type: "noul" } } },
    });
    expect(api.requests[1]).toMatchObject({ body: { questions: { crime: { type: "choice", criteria: { incident: expect.any(String) } } } } });
    expect(filtered.answers).toEqual([{ passes: true }]);
    expect(classified.answers).toEqual([{ reportsIncident: true }]);
    expect(filtered.usage).toEqual([{ model: "jev-latest", inputTokens: 1000, outputTokens: 12, costUsd: 0.000042 }]);
  });
});

describe("choosing the adapters at the composition root", () => {
  it("refuses a model whose price is unknown, so no spend goes unrecorded", () => {
    expect(() => filterFrom("anthropic:claude-unknown-1")).toThrow(/No price is known/);
  });

  it("names every stage after its adapter and prompt version, the same way", () => {
    const stages = llmStagesFromEnv({ LLM_FILTER: "jev", LLM_CLASSIFIER: "google:gemini-2.5-flash-lite" });

    expect([stages.filter.name, stages.classifier.name, stages.extractor.name]).toEqual([
      "typesafe/jev-latest@extract-v2",
      "google/gemini-2.5-flash-lite@extract-v2",
      "anthropic/claude-sonnet-5-5@extract-v2",
    ]);
  });

  it("keeps Message Batches out of the jobs, which expire long before a batch may end, but lets assess use them", () => {
    const env = { LLM_EXTRACTOR: "anthropic:claude-sonnet-5-5:batch" };

    expect(() => llmStagesFromEnv(env, "jobs")).toThrow(/LLM_EXTRACTOR="anthropic:claude-sonnet-5-5:batch" cannot run in the pipeline's jobs/);
    expect(llmStagesFromEnv(env, "command").extractor.name).toBe("anthropic/claude-sonnet-5-5+batch@extract-v2");
  });

  it("keeps OpenAI Decisions out of the backfill, whose budget needs a known price, but lets it use batches", () => {
    const chosen = { LLM_CLASSIFIER: "anthropic:claude-haiku-5-5:batch", LLM_EXTRACTOR: "anthropic:claude-sonnet-5-5:batch" };

    expect(() => llmStagesFromEnv({ ...chosen, LLM_CLASSIFIER: "openai-decisions" }, "backfill")).toThrow(/price/);
    expect(llmStagesFromEnv(chosen, "backfill").extractor.name).toContain("+batch");
  });

  it("does not start the backfill with models nobody chose: the classifier and the extractor must be set", () => {
    expect(() => llmStagesFromEnv({ LLM_CLASSIFIER: "anthropic:claude-haiku-5-5" }, "backfill")).toThrow(/LLM_EXTRACTOR/);
  });

  it("keeps OpenAI Decisions out of the jobs until its price is published", () => {
    const env = { LLM_FILTER: "openai-decisions" };

    expect(() => llmStagesFromEnv(env, "jobs")).toThrow(/price/);
    expect(llmStagesFromEnv(env, "command").filter.name).toBe("openai-decisions/gpt-6-luna@extract-v2");
  });
});
