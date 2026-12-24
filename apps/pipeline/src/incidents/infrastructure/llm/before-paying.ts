import type { ClaudeRunner } from "./claude-code.ts";
import type { BatchJournal } from "./message-batches.ts";
import type { LlmTransport } from "./transport.ts";

/** What a run must still hold in order to spend: it throws when it no longer does. */
export type BeforePaying = () => Promise<void>;

/**
 * The transport and the journal that ask `check` right before each paid call, and make none once it throws.
 * A batch is asked about before the journal writes it down, so one never sent leaves nothing to settle.
 */
export function checkedBeforePaying(check: BeforePaying, { transport, journal }: { transport: LlmTransport; journal: BatchJournal }) {
  return {
    async transport(request) {
      if (request.method === "POST" && !request.unrepeatable) await check();
      return transport(request);
    },
    journal: {
      ...journal,
      async open(requests, purpose) {
        await check();
        return journal.open(requests, purpose);
      },
    },
  } satisfies { transport: LlmTransport; journal: BatchJournal };
}

/** The same for Claude Code, whose calls use up a subscription. */
export const claudeCheckedBeforePaying =
  (check: BeforePaying, run: ClaudeRunner): ClaudeRunner =>
  async (call) => {
    await check();
    return run(call);
  };
