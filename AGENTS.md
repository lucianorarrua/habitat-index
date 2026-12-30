## Branches and worktrees

The main checkout (`/home/larrua/Projects/habitat-index`) stays on `main`, clean and fast-forwarded to `origin/main`: it is where work starts and where finished work lands, never where it is done. The one exception is the user explicitly asking to work in the main checkout or directly on `main`; only then does the work happen there.

**Every implementation gets its own worktree**: anything that will end in a commit (an issue, a fix, a refactor, a docs change). Reading, answering questions and planning need none.

1. **Sweep** (below), then create the worktree from a fresh `origin/main`: `git worktree add .claude/worktrees/<name> -b <branch> origin/main`. The branch is `<type>/<issue>-<slug>` (`feat/12-crime-layer`); `feat`, `fix` and `perf` branches always carry their issue, and only the other types may use `<type>/<slug>` without one; `<name>` is the branch with `/` replaced by `-`. A ticket `/implement-stack` stacks on another starts from that ticket's branch instead of `origin/main`. Worktrees live inside the repo under `.claude/worktrees/` (git-ignored), never in a sibling directory.
2. **Wire up.** For an implementation worktree, symlink the main checkout's `.env` and `.env.local`, whichever exist, into the worktree: `ln -s <main>/<file> <worktree>/<file>`, where `<main>` is the main checkout path above. Never link `.env.prod` or any other production secret. Symlinks keep one copy, so the worktree runs right away and every change reaches all worktrees at once. Once the monorepo exists (#6), also:
   - Run `pnpm install --frozen-lockfile --prefer-offline` in the worktree. pnpm keeps one global content-addressable store on the same filesystem, so packages hardlink in near-instantly.
   - Symlink turbo's local cache to the main checkout's: `mkdir -p <main>/.turbo/cache <worktree>/.turbo && ln -s <main>/.turbo/cache <worktree>/.turbo/cache`. Main and every worktree then share one cache, so a task built in any of them is a cache hit in the others, with no per-run variable and nothing committed.

   These steps belong in a root setup script, run once per new worktree, as soon as #6 adds one.

   PR review worktrees skip this step and follow `/review-pr-flow` instead: no env files until execution is cleared, and then copies of only the ones needed, never symlinks; a scriptless install; no shared turbo cache.
3. **Hand off.** `WORKTREE_SESSION_LAUNCHER`, when set, names a per-developer executable that starts a fresh agent session inside a worktree: `"$WORKTREE_SESSION_LAUNCHER" <worktree-abs-path> <title> <prompt>` (exit 0 = launched). If `git rev-parse --show-toplevel` is already the worktree, work there. Otherwise call the launcher with a self-contained prompt that restarts the same task (the same slash command and arguments, or the request restated in full); on exit 0, report the worktree path and title and stop, since the new session owns the work. On a non-zero exit, report the exit code and output and stop: the launcher can fail after the session already started, so it runs once. A subagent that `/implement-stack` starts in a worktree is that worktree's session: the launcher is not called. With the variable unset, continue in the current session, run every command inside the worktree, and say so in one line.
4. **Finish in the worktree.** The implementation, its commits, `/pr`, and any code review the user asks for (`/code-review`, `/review-pr-flow`) all run from that worktree.

### No dead branches or worktrees

A branch and its worktree live exactly as long as their work is open. Once an issue is closed or its PR is merged or closed, neither its branch nor its worktree exists anymore, locally or on GitHub.

**Sweep** before creating a worktree and whenever the user asks for a cleanup: `git fetch --prune origin`, then check every local branch other than `main` and every worktree under `.claude/worktrees/`. One is dead when its PR is merged or closed (`gh pr list --head <branch> --state all --json number,state`), when the issue in its name is closed (`gh issue view <N> --json state`), or when its upstream reads `[gone]` in `git branch -vv`. For each dead one: `git worktree remove <path>`, `git branch -D <branch>`, and `git push origin --delete <branch>` when the remote branch still exists.

Keep, and report to the user, a worktree with uncommitted or untracked changes, a branch holding commits its PR never received (its head is neither the PR's `headRefOid` nor an ancestor of it; a squash merge leaves the received commits on no remote, which is fine), a branch with no PR and commits on no remote, and the worktree this session runs in. `/land-pr` sweeps the PR it merges.

`gh-pages` is a permanent branch that serves the public site: never sweep it, locally or on GitHub.

## Commit and PR titles

Every subject that lands on `main` follows Conventional Commits: `<type>(<scope>): <summary>`, where `<type>` is one of `feat`, `fix`, `perf`, `refactor`, `chore`, `docs`, `ci`, `test`, `build`, `style`, `revert`. Pick the type by what the change does for the system. `feat`, `fix` and `perf` carry their GitHub issue as scope (`feat(#6): scaffold the monorepo`); the other types may take an area as scope (`docs(agents): ...`) and need no issue. Add `!` before the colon only when a contract breaks.

The PR title becomes the squash subject on `main`, so check it before `/pr` and before merging. When it does not conform, propose a conforming title and ask; retitle only once the user agrees. The branch carries the same type as the title (step 1 of Branches and worktrees).

## Code language

All code is in English: identifiers, types, functions, errors, CLI commands, package and turbo scripts, DB tables and columns, exported JSON and schema fields, test names, comments, lint messages and commit messages. Only user-facing text (UI copy) is in Spanish, the app's single language for now; i18n with Spanish as the only locale may come later.

Every file and directory name in the repo is in English, documentation, ADRs, migrations and data included. This covers names only: documents written in Spanish stay in Spanish. Proper names, domain terms with no translation and names taken from an external source stay as they are (`gran-santa-fe`, `georef`, the `policiales` feed). The only exception is `apps/web/metodologia.html`: its name is the public URL `/metodologia`, which users read in Spanish.

Domain terms keep their Spanish names in prose and in `GLOSSARY.md`, and take an English name in code. When a glossary term has no English code name yet, pick one and add it to that entry as a `_Code_:` line (`_Code_: Cell`).

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for lucianorarrua/habitat-index (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default canonical labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
