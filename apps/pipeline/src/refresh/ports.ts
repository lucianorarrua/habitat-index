/** How a command ended, with what it printed on standard output and on standard error when that was collected. */
export type CommandResult = { code: number; output: string; errors: string };

export type CommandOptions = {
  /** Variables on top of this process's. */
  env?: Record<string, string>;
  /**
   * What happens to what the command prints: `show`, the default, prints it live and collects it too; `collect` only
   * collects it; `terminal` gives the command this terminal, and collects nothing.
   */
  output?: "show" | "collect" | "terminal";
  /** Files to read standard input from and to write standard output to. */
  stdin?: string;
  stdout?: string;
};

/** What a refresh needs of the outside. Tests pass fakes, and a temporary folder as `root`. */
export type RefreshDeps = {
  /** The checkout, as an absolute path. */
  root: string;
  /** Runs a command in `root` and waits for it to end, whatever its exit code. */
  run: (command: string, args: string[], options?: CommandOptions) => Promise<CommandResult>;
  now: () => Date;
  say: (text: string) => void;
  /** Whether there is a terminal to ask on. */
  interactive: boolean;
  /** What the operator answered, or `undefined` when they closed the terminal instead. */
  ask: (question: string) => Promise<string | undefined>;
  /** The free disk space where the backups go. */
  freeBytes: (directory: string) => Promise<number>;
  /** The model of each stage, as the settings choose them. Fails when one is not known. */
  models: () => string[];
  /** Fails when Claude Code is not signed in with a subscription. `undefined` when no configured model uses it. */
  checkSubscription?: () => Promise<void>;
  /** The operator's program that writes the file of listings, as a shell command. */
  listingsCommand?: string;
  database: {
    /** Runs `work` unless a backfill, a reprocess, a worker or another refresh is running: then it fails. */
    exclusively: <T>(work: () => Promise<T>) => Promise<T>;
    /** Fails unless the work above still holds the lock: once its connection drops, another run may have started. */
    checkLock: () => Promise<void>;
    /** Which database the commands use, to tell it from any other. Fails when it does not answer. */
    identity: () => Promise<string>;
    /** The next transaction's number: while it is the same, nothing wrote to the database. */
    nextTransaction: () => Promise<string>;
    sizeBytes: () => Promise<number>;
    /** How many Incidents wait for a person to review them. */
    pendingReview: () => Promise<number>;
    /** How many current Publications the model has not assessed yet. */
    unassessed: () => Promise<number>;
    /** How many Publications were found but wait for their page to be asked for again. */
    pagesNotRead: () => Promise<number>;
  };
};

/** Why a refresh stopped, in words for the operator, who needs no stack trace. */
export class RefreshStopped extends Error {}
