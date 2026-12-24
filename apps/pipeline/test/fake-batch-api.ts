import type { LlmRequest, LlmResponse, LlmTransport } from "../src/incidents/index.ts";

type BatchRequest = { custom_id: string; params: { messages: unknown } };

/** Prices of the models the tests use, halved as in a batch: 1000 input and 100 output tokens. */
const USAGE = { input_tokens: 1000, output_tokens: 100 };

/** A message that answers `answer`, as Claude would. */
const messageOf = (answer: unknown) => ({
  content: [{ type: "text", text: JSON.stringify(answer) }],
  stop_reason: "end_turn",
  usage: USAGE,
});

/**
 * In-memory Message Batches API, which outlives the runs that call it: it creates a batch per POST (`b1`,
 * `b2`...), ends it at once and charges each request that succeeds.
 */
export function fakeBatchApi() {
  const batches = new Map<string, BatchRequest[]>();
  const charged = new Set<string>();
  const requests: LlmRequest[] = [];
  const createdAt = new Map<string, string>();
  let answer: (text: string) => unknown = () => ({ reportsIncident: false, discardReason: "not_crime", incidents: [] });
  let result: (batchId: string, text: string) => unknown = () => undefined;
  let intercept: (request: LlmRequest) => LlmResponse | Promise<LlmResponse> | undefined = () => undefined;

  const json = (body: unknown): LlmResponse => ({ status: 200, body: JSON.stringify(body) });
  const state = (id: string) => ({
    id,
    processing_status: "ended",
    results_url: null,
    created_at: createdAt.get(id),
    request_counts: { processing: 0, succeeded: batches.get(id)!.length },
  });
  const create = (request: LlmRequest) => {
    const id = `b${batches.size + 1}`;
    batches.set(id, (request.body as { requests: BatchRequest[] }).requests);
    createdAt.set(id, new Date().toISOString());
    return id;
  };

  const transport: LlmTransport = async (request) => {
    requests.push(request);
    const intercepted = await intercept(request);
    if (intercepted) return intercepted;
    if (request.method === "POST") return json(state(create(request)));
    const [, id, results] = /\/batches\/(\w+)(\/results)?$/.exec(request.url) ?? [];
    if (!id) return json({ data: [...batches.keys()].map(state) });
    const batch = batches.get(id);
    if (!batch) return { status: 404, body: "" };
    if (!results) return json(state(id));
    const lines = batch.map(({ custom_id, params }) => {
      const text = JSON.stringify(params.messages);
      const special = result(id, text);
      if (!special) charged.add(`${id}/${custom_id}`);
      return JSON.stringify({ custom_id, result: special ?? { type: "succeeded", message: messageOf(answer(text)) } });
    });
    // Results come in any order.
    return { status: 200, body: lines.reverse().join("\n") };
  };

  return {
    transport,
    requests,
    /** Creates the request's batch without anyone hearing about it. */
    create,
    /** How many calls the API charged for, each once however often it is read. */
    charged: () => charged.size,
    /** How many requests each batch sent has. */
    sizes: () => [...batches.values()].map((batch) => batch.length),
    /** Sets the JSON the model answers to a prompt. */
    answers(to: typeof answer) {
      answer = to;
    },
    /** Sets the result, other than a success, of a request of a batch. */
    fails(by: typeof result) {
      result = by;
    },
    /** Answers a request in the API's place, unless it gives `undefined`. */
    intercept(by: typeof intercept) {
      intercept = by;
    },
    reset() {
      batches.clear();
      charged.clear();
      createdAt.clear();
      requests.length = 0;
      answer = () => ({ reportsIncident: false, discardReason: "not_crime", incidents: [] });
      result = () => undefined;
      intercept = () => undefined;
    },
  };
}
