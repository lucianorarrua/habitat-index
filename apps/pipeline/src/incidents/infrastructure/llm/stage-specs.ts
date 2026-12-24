import type { DuplicateJudge, IncidentExtractor, PublicationClassifier, PublicationFilter } from "../../domain/ports.ts";
import { keywordFilter } from "../keyword-filter.ts";
import { anthropicModels, anthropicSentBatches } from "./anthropic.ts";
import { claudeCodeModels, type ClaudeRunner, onSubscription, spawnClaude } from "./claude-code.ts";
import { googleModels } from "./google.ts";
import { type BeforePaying, checkedBeforePaying, claudeCheckedBeforePaying } from "./before-paying.ts";
import { type BatchJournal, memoryBatchJournal } from "./message-batches.ts";
import { openAiDecisions } from "./openai-decisions.ts";
import { fetchLlmTransport, type LlmTransport, requireKey } from "./transport.ts";
import { typeSafeJev } from "./typesafe-jev.ts";

/**
 * A stage's adapter, named as `provider[:model][:batch]`:
 * - `keyword` (filter only, free);
 * - `anthropic:<model>[:batch]`, e.g. `anthropic:claude-haiku-5-5`;
 * - `claude-code:<model>`, e.g. `claude-code:claude-sonnet-5-6`: the Claude subscription of whoever runs it, with no
 *   API key (every stage but the filter);
 * - `google:<model>`, e.g. `google:gemini-2.5-flash-lite`;
 * - `openai-decisions[:<model>]` and `jev[:<model>]` (filter and classifier only: they do not extract).
 *
 * The duplicate judge takes `anthropic:<model>`, `claude-code:<model>` or `google:<model>`.
 */
export type StageSpec = string;

/** The stages' default adapters until the evaluation picks each one; `.env.local` overrides them. */
export const DEFAULT_STAGE_SPECS = {
  filter: "keyword",
  classifier: "anthropic:claude-haiku-5-5",
  extractor: "anthropic:claude-sonnet-5-5",
  judge: "anthropic:claude-haiku-5-5",
};

type Provider = {
  filter?: () => PublicationFilter;
  classifier?: () => PublicationClassifier;
  extractor?: () => IncidentExtractor;
  judge?: () => DuplicateJudge;
};

/** How the adapters reach the models. */
type Access = { transport: LlmTransport; journal?: BatchJournal; claude?: ClaudeRunner };

function provider(spec: StageSpec, { transport, journal, claude }: Access): Provider {
  const [name = "", model, mode] = spec.split(":");
  switch (name) {
    case "keyword":
      return { filter: keywordFilter };
    case "anthropic":
      if (!model) break;
      return anthropicModels({ model, transport, apiKey: () => requireKey("ANTHROPIC_API_KEY"), batch: mode === "batch", journal });
    case "claude-code":
      if (!model || mode) break;
      return claudeCodeModels({ model, run: claude });
    case "google":
      if (!model) break;
      return googleModels({ model, transport, apiKey: () => requireKey("GEMINI_API_KEY") });
    case "openai-decisions":
      return openAiDecisions({ model, transport, apiKey: () => requireKey("OPENAI_API_KEY") });
    case "jev":
      return typeSafeJev({ model, transport, apiKey: () => requireKey("TYPESAFE_API_KEY") });
  }
  throw new Error(`Unknown model "${spec}". Options: keyword, anthropic:<model>, claude-code:<model>, google:<model>, openai-decisions, jev.`);
}

function stage<K extends keyof Provider>(spec: StageSpec, kind: K, access: Access): NonNullable<Provider[K]> {
  const make = provider(spec, access)[kind];
  if (!make) throw new Error(`"${spec}" cannot act as the ${kind}.`);
  return make as NonNullable<Provider[K]>;
}

export const filterFrom = (spec: StageSpec, transport: LlmTransport = fetchLlmTransport()) => stage(spec, "filter", { transport })();
export const classifierFrom = (spec: StageSpec, transport: LlmTransport = fetchLlmTransport()) =>
  stage(spec, "classifier", { transport })();
export const extractorFrom = (spec: StageSpec, transport: LlmTransport = fetchLlmTransport()) =>
  stage(spec, "extractor", { transport })();
export const judgeFrom = (spec: StageSpec, transport: LlmTransport = fetchLlmTransport()) => stage(spec, "judge", { transport })();

/**
 * Where the stages run: `jobs` in pg-boss jobs (the `worker`, and `scan`, which works the jobs it
 * causes), `backfill` in the historical backfill, `command` in any other one-off command such as `assess`.
 */
export type StageRunner = "jobs" | "backfill" | "command";

/**
 * Why a spec cannot run in pg-boss jobs or in the backfill, or `undefined` when it can:
 * - a Message Batch (`:batch`) can take up to 24 h, while a job expires within minutes and is then
 *   retried, sending and paying for the batch again. The backfill is no job, so it may use one;
 * - Claude Code uses up its user's own subscription, so it runs only when they start the command themselves;
 * - OpenAI's Decisions API has no published price yet, so its spend would be a guess (see
 *   `OPENAI_DECISIONS_PRICES`). `evaluate` and `assess` may still use it.
 */
function unfitFor(runner: "jobs" | "backfill", spec: StageSpec): string | undefined {
  const [name, , mode] = spec.split(":");
  if (runner === "jobs" && mode === "batch") return "a Message Batch can take up to 24 h, longer than a job may run; use it only with the assess and backfill commands";
  if (runner === "jobs" && name === "claude-code") return "it would use up your Claude subscription in the background; use it only with the assess and backfill commands";
  if (name === "openai-decisions") return "OpenAI has not published the Decisions API's price yet, so its spend cannot be budgeted";
  return undefined;
}

/**
 * The LLM stages the environment names (`LLM_FILTER`, `LLM_CLASSIFIER`, `LLM_EXTRACTOR`, `LLM_DEDUPLICATOR`), falling back
 * to the defaults. For `jobs` and `backfill`, a spec that cannot run there is refused up front, so the
 * command does not start with it. The backfill also needs its classifier and extractor chosen: its budget is
 * spent once, nearly all of it on them, so neither falls back to a default (the filter and the duplicate judge
 * do). `journal` remembers the batches sent across runs, and `beforePaying` is asked right before each paid
 * call. API keys are read only when a model is called.
 */
export function llmStagesFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  runner: StageRunner = "command",
  { journal: batches = memoryBatchJournal(), beforePaying = async () => {} }: { journal?: BatchJournal; beforePaying?: BeforePaying } = {},
) {
  if (runner === "backfill") {
    const missing = ["LLM_CLASSIFIER", "LLM_EXTRACTOR"].filter((variable) => !env[variable]);
    if (missing.length > 0) throw new Error(`Choose the backfill's models first (see evaluate): ${missing.join(" and ")} not set in .env.local.`);
  }
  const specs = {
    LLM_FILTER: env.LLM_FILTER || DEFAULT_STAGE_SPECS.filter,
    LLM_CLASSIFIER: env.LLM_CLASSIFIER || DEFAULT_STAGE_SPECS.classifier,
    LLM_EXTRACTOR: env.LLM_EXTRACTOR || DEFAULT_STAGE_SPECS.extractor,
    LLM_DEDUPLICATOR: env.LLM_DEDUPLICATOR || DEFAULT_STAGE_SPECS.judge,
  };
  if (runner !== "command") {
    for (const [variable, spec] of Object.entries(specs)) {
      const reason = unfitFor(runner, spec);
      if (reason) throw new Error(`${variable}="${spec}" cannot run in the ${runner === "jobs" ? "pipeline's jobs" : "backfill"}: ${reason}.`);
    }
  }
  const { transport, journal } = checkedBeforePaying(beforePaying, { transport: fetchLlmTransport(), journal: batches });
  const access = { transport, journal, claude: onSubscription(claudeCheckedBeforePaying(beforePaying, spawnClaude())) };
  return {
    filter: stage(specs.LLM_FILTER, "filter", access)(),
    classifier: stage(specs.LLM_CLASSIFIER, "classifier", access)(),
    extractor: stage(specs.LLM_EXTRACTOR, "extractor", access)(),
    judge: stage(specs.LLM_DEDUPLICATOR, "judge", access)(),
    batches: anthropicSentBatches({ transport, journal, apiKey: () => requireKey("ANTHROPIC_API_KEY") }),
  };
}
