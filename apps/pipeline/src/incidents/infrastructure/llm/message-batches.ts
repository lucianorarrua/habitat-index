import { createHash } from "node:crypto";
import { LlmStageError, type LlmUsage, type SpendStage } from "../../domain/ports.ts";
import { callJson, isTransient, LlmApiError, type LlmTransport, refusedUnprocessed } from "./transport.ts";

const BATCHES = "https://api.anthropic.com/v1/messages/batches";

/** How many batches a request may go in before the stage gives up on it. */
const BATCH_ATTEMPTS = 3;

/** Failed GETs in a row before giving up on a batch: at one every 30 s, the 24 h a batch may take. */
const MAX_BATCH_GET_FAILURES = 2880;

/** How long before our record of a sending the API's clock may say the batch was created. */
const CLOCK_SKEW_MS = 60_000;

export type Message = {
  content: { type: string; text?: string }[];
  stop_reason: string | null;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens?: number | null;
    cache_read_input_tokens?: number | null;
  };
};

type Batch = {
  id: string;
  processing_status: "in_progress" | "canceling" | "ended";
  results_url: string | null;
  created_at?: string;
  request_counts?: Record<string, number>;
};

type BatchResult = {
  custom_id: string;
  result:
    | { type: "succeeded"; message: Message }
    | { type: "errored"; error?: { error?: { type?: string; message?: string } } }
    | { type: "canceled" | "expired" };
};

/** How a request ended for good: with its message, or rejected by the API as invalid, which would happen again. */
export type RequestOutcome = { message: Message } | { rejection: string };

/** What a batch is sent for. */
export type BatchPurpose = { stage: SpendStage; model: string };

/** A batch that was about to be sent, whose id the API never gave us. */
export type BatchIntent = BatchPurpose & { id: string; requests: string[]; sentAt: Date };

/**
 * Remembers which batch carries each request, by the request's hash, so one paid for is read again rather
 * than sent again, whatever others it goes with next time. A batch is written down before it is sent.
 */
export interface BatchJournal {
  /** The id of the confirmed batch that carries each of the requests already sent. */
  find(requests: string[]): Promise<Map<string, string>>;
  /** Writes down that a batch with these requests is about to be sent; returns the intent's id. */
  open(requests: string[], purpose: BatchPurpose): Promise<string>;
  /** The API created the intent's batch, under this id. */
  confirm(intent: string, batchId: string): Promise<void>;
  /** The intent's batch was never created. */
  cancel(intent: string): Promise<void>;
  /** The oldest intent neither confirmed nor cancelled. */
  unconfirmed(): Promise<BatchIntent | undefined>;
  /** Those of the batches that are written down. */
  known(batchIds: string[]): Promise<Set<string>>;
  /** The confirmed batches whose cost was never recorded. */
  unbilled(): Promise<{ batchId: string; model: string }[]>;
  /**
   * Records what the batch cost, unless it already did, and forgets its requests other than the `answered`,
   * so they are sent again: all of it at once. Returns the usage left for the caller to record.
   */
  settle(batchId: string, usage: LlmUsage[], answered: string[]): Promise<LlmUsage[]>;
}

/** A journal that lasts as long as the process, for the runs with nothing to take up again, such as an evaluation. */
export function memoryBatchJournal(): BatchJournal {
  const intents = new Map<string, BatchPurpose & { requests: string[] }>();
  const batches = new Map<string, { model: string; billed: boolean }>();
  const carriers = new Map<string, string>();
  return {
    find: async (requests) => new Map(requests.flatMap((request) => (carriers.has(request) ? [[request, carriers.get(request)!]] : []))),
    async open(requests, purpose) {
      const id = String(intents.size + 1);
      intents.set(id, { ...purpose, requests });
      return id;
    },
    async confirm(intent, batchId) {
      const { model, requests } = intents.get(intent)!;
      batches.set(batchId, { model, billed: false });
      for (const request of requests) carriers.set(request, batchId);
    },
    cancel: async () => {},
    // Nobody could settle it once the process ends, so the failure itself is all there is to report.
    unconfirmed: async () => undefined,
    known: async (batchIds) => new Set(batchIds.filter((id) => batches.has(id))),
    unbilled: async () => [...batches].flatMap(([batchId, { model, billed }]) => (billed ? [] : [{ batchId, model }])),
    async settle(batchId, usage, answered) {
      const batch = batches.get(batchId)!;
      const kept = new Set(answered);
      for (const [request, carrier] of carriers) if (carrier === batchId && !kept.has(request)) carriers.delete(request);
      if (batch.billed) return [];
      batch.billed = true;
      return usage;
    },
  };
}

/** A batch the API may have created, and charged, without our knowing: only the operator can tell. */
export class UnconfirmedBatch extends LlmStageError {}

const resolveCommand = (answer: string) => `pnpm -F @habitat/pipeline pipeline backfill batch ${answer}`;

/** A request's hash, which is also its `custom_id`. */
const idOf = (params: unknown) => createHash("sha256").update(JSON.stringify(params)).digest("hex");

export type MessageBatchesOptions = {
  transport: LlmTransport;
  headers: () => Record<string, string>;
  journal?: BatchJournal;
  pollIntervalMs?: number;
  /** What a batch's message cost. */
  costOf: (model: string, message: Message) => LlmUsage;
};

/** Sends requests as Anthropic Message Batches, taking up those the journal says were already sent. */
export function messageBatches({ transport, headers, journal = memoryBatchJournal(), pollIntervalMs = 30_000, costOf }: MessageBatchesOptions) {
  /**
   * GETs from a batch already sent, waiting out a network or provider failure: the batch goes on and is
   * paid for anyway, so giving up would lose its answers. Any other error status throws.
   */
  const getPatiently = async (url: string): Promise<string> => {
    const request = { method: "GET", url, headers: headers() } as const;
    for (let failures = 0; ; failures++) {
      try {
        const response = await transport(request);
        if (response.status < 400) return response.body;
        throw new LlmApiError(request, response.status, response.body);
      } catch (error) {
        const passing = !(error instanceof LlmApiError) || isTransient(error.status);
        if (!passing || failures >= MAX_BATCH_GET_FAILURES) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  };

  /** Waits for the batch to end and returns each request's result by its id: they come in any order. */
  const resultsOf = async (batchId: string): Promise<Map<string, BatchResult["result"]>> => {
    let batch: Batch;
    while ((batch = JSON.parse(await getPatiently(`${BATCHES}/${batchId}`)) as Batch).processing_status !== "ended") {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
    const lines = await getPatiently(batch.results_url ?? `${BATCHES}/${batchId}/results`);
    const results = lines.split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line) as BatchResult);
    return new Map(results.map(({ custom_id, result }) => [custom_id, result]));
  };

  /**
   * Waits for a batch, records its cost and returns the outcome of the requests it settled. Those that
   * errored or expired, which are not charged, are forgotten, so they go again in another batch.
   */
  const settle = async (batchId: string, model: string) => {
    const usage: LlmUsage[] = [];
    const outcomes = new Map<string, RequestOutcome>();
    for (const [id, result] of await resultsOf(batchId)) {
      if (result.type === "succeeded") {
        usage.push(costOf(model, result.message));
        outcomes.set(id, { message: result.message });
      } else if (result.type === "errored" && result.error?.error?.type === "invalid_request_error") {
        outcomes.set(id, { rejection: result.error.error.message ?? "invalid request" });
      }
    }
    return { outcomes, unrecorded: await journal.settle(batchId, usage, [...outcomes.keys()]) };
  };

  /** The batches the API holds that could be the intent's: created since, with as many requests, and not ours already. */
  const candidatesFor = async (intent: BatchIntent): Promise<string[]> => {
    try {
      const { data } = await callJson<{ data: Batch[] }>(transport, { method: "GET", url: `${BATCHES}?limit=100`, headers: headers() });
      const since = intent.sentAt.getTime() - CLOCK_SKEW_MS;
      const alike = data.filter(({ created_at, request_counts }) => {
        const size = Object.values(request_counts ?? {}).reduce((total, count) => total + count, 0);
        return Date.parse(created_at ?? "") >= since && size === intent.requests.length;
      });
      const known = await journal.known(alike.map(({ id }) => id));
      return alike.map(({ id }) => id).filter((id) => !known.has(id));
    } catch {
      return []; // They only help the operator look.
    }
  };

  /** Throws when a batch was never confirmed, telling the operator how to settle it. */
  const refuseUnconfirmed = async () => {
    const intent = await journal.unconfirmed();
    if (!intent) return;
    const candidates = await candidatesFor(intent);
    throw new UnconfirmedBatch(
      [
        `A Message Batch may have been created, and charged, without its id reaching us: ${intent.requests.length} requests of the ` +
          `${intent.stage} stage to ${intent.model}, sent at ${intent.sentAt.toISOString()}. No batch is sent until you settle it.`,
        "Look in the Claude Console, under Batches, for one created at that time with that many requests" +
          (candidates.length > 0 ? `; these match: ${candidates.join(", ")}.` : "."),
        `- If it is there: ${resolveCommand("<its id>")}`,
        `- If it is not: ${resolveCommand("none")} (its requests will be sent, and paid for, again)`,
      ].join("\n"),
      [],
    );
  };

  const send = async (requests: Map<string, unknown>, purpose: BatchPurpose): Promise<string> => {
    await refuseUnconfirmed();
    const request = {
      method: "POST",
      url: BATCHES,
      headers: headers(),
      body: { requests: [...requests].map(([custom_id, params]) => ({ custom_id, params })) },
      unrepeatable: true,
    } as const;
    const intent = await journal.open([...requests.keys()], purpose);
    let batch: Batch;
    try {
      batch = await callJson<Batch>(transport, request);
      if (!batch.id) throw new Error("The API created a batch but gave no id for it.");
    } catch (error) {
      if (error instanceof LlmApiError && refusedUnprocessed(error.status)) await journal.cancel(intent);
      else await refuseUnconfirmed();
      throw error;
    }
    await journal.confirm(intent, batch.id);
    return batch.id;
  };

  return {
    /** Which of the requests are in a batch already sent, so asking for them costs nothing more. */
    async areSent(requests: unknown[]): Promise<boolean[]> {
      const ids = requests.map(idOf);
      const sent = await journal.find(ids);
      return ids.map((id) => sent.has(id));
    },

    /**
     * Sends in one batch the requests not sent yet, waits for every batch that carries one of them and returns
     * their outcomes, in order. The ones that errored or expired go again, in up to `BATCH_ATTEMPTS` batches.
     * If some never succeed it fails, and running it again reads the others' answers from their batches.
     * `usage` is only what the journal does not record itself.
     */
    async run(requests: { key: string; params: unknown }[], purpose: BatchPurpose): Promise<{ outcomes: RequestOutcome[]; usage: LlmUsage[] }> {
      const usage: LlmUsage[] = [];
      const ids = requests.map(({ params }) => idOf(params));
      const byId = new Map(requests.map((request, i) => [ids[i]!, request]));
      const settled = new Map<string, RequestOutcome>();
      try {
        for (let sends = 0; ; ) {
          const waiting = [...byId.keys()].filter((id) => !settled.has(id));
          if (waiting.length === 0) return { outcomes: ids.map((id) => settled.get(id)!), usage };
          const sent = await journal.find(waiting);
          const batchIds = new Set(sent.values());
          const unsent = waiting.filter((id) => !sent.has(id));
          if (unsent.length > 0) {
            if (sends++ === BATCH_ATTEMPTS) {
              throw new Error(`${BATCH_ATTEMPTS} batches did not succeed for ${unsent.map((id) => byId.get(id)!.key).join(", ")}.`);
            }
            batchIds.add(await send(new Map(unsent.map((id) => [id, byId.get(id)!.params])), purpose));
          }
          for (const batchId of batchIds) {
            const { outcomes, unrecorded } = await settle(batchId, purpose.model);
            usage.push(...unrecorded);
            for (const id of waiting) if (outcomes.has(id)) settled.set(id, outcomes.get(id)!);
          }
        }
      } catch (error) {
        if (error instanceof UnconfirmedBatch) throw new UnconfirmedBatch(error.message, usage, { cause: error });
        throw new LlmStageError(error instanceof Error ? error.message : String(error), usage, { cause: error });
      }
    },

    async settleOpen() {
      await refuseUnconfirmed();
      for (const { batchId, model } of await journal.unbilled()) await settle(batchId, model);
    },

    /** Checks the operator's answer against the requests in the batch: a wrong id would lose the right one's cost. */
    async resolve(batchId: string | null) {
      const refuse = (reason: string) => new UnconfirmedBatch(reason, []);
      const intent = await journal.unconfirmed();
      if (!intent) throw refuse("Every Message Batch is confirmed: there is nothing to settle.");
      if (batchId === null) return journal.cancel(intent.id);
      if ((await journal.known([batchId])).size > 0) throw refuse(`${batchId} is another batch, already written down.`);
      const results = await resultsOf(batchId).catch((error: unknown) => {
        if (error instanceof LlmApiError && error.status === 404) throw refuse(`The API has no batch ${batchId}, or no longer keeps its results.`);
        throw error;
      });
      const requests = new Set(intent.requests);
      if (results.size === 0 || ![...results.keys()].every((id) => requests.has(id))) {
        throw refuse(`${batchId} does not carry the requests of the unconfirmed batch.`);
      }
      await journal.confirm(intent.id, batchId);
    },
  };
}
