## Branches and worktrees

The main checkout (`/home/larrua/Projects/habitat-index`) stays on `main`, clean and fast-forwarded to `origin/main`: it is where work starts and where finished work lands, never where it is done. The one exception is the user explicitly asking to work in the main checkout or directly on `main`; only then does the work happen there.

**Every implementation gets its own worktree**: anything that will end in a commit (an issue, a fix, a refactor, a docs change). Reading, answering questions and planning need none.

1. **Sweep** (below), then create the worktree from a fresh `origin/main`: `git worktree add .claude/worktrees/<name> -b <branch> origin/main`. The branch is `<type>/<issue>-<slug>` (`feat/12-crime-layer`), or `<type>/<slug>` without an issue; `<name>` is the branch with `/` replaced by `-`. Worktrees live inside the repo under `.claude/worktrees/` (git-ignored), never in a sibling directory.
2. **Hand off.** `WORKTREE_SESSION_LAUNCHER`, when set, names a per-developer executable that starts a fresh agent session inside a worktree: `"$WORKTREE_SESSION_LAUNCHER" <worktree-abs-path> <title> <prompt>` (exit 0 = launched). If `git rev-parse --show-toplevel` is already the worktree, work there. Otherwise call the launcher with a self-contained prompt that restarts the same task (the same slash command and arguments, or the request restated in full); on exit 0, report the worktree path and title and stop, since the new session owns the work. On a non-zero exit, report the exit code and output and stop: the launcher can fail after the session already started, so it runs once. With the variable unset, continue in the current session, run every command inside the worktree, and say so in one line.
3. **Finish in the worktree.** The implementation, its commits, `/pr`, and any code review the user asks for (`/code-review`, `/review-pr-flow`) all run from that worktree.

### No dead branches or worktrees

A branch and its worktree live exactly as long as their work is open. Once an issue is closed or its PR is merged or closed, neither its branch nor its worktree exists anymore, locally or on GitHub.

**Sweep** before creating a worktree and whenever the user asks for a cleanup: `git fetch --prune origin`, then check every local branch other than `main` and every worktree under `.claude/worktrees/`. One is dead when its PR is merged or closed (`gh pr list --head <branch> --state all --json number,state`), when the issue in its name is closed (`gh issue view <N> --json state`), or when its upstream reads `[gone]` in `git branch -vv`. For each dead one: `git worktree remove <path>`, `git branch -D <branch>`, and `git push origin --delete <branch>` when the remote branch still exists.

Keep, and report to the user, a worktree with uncommitted or untracked changes, a branch holding commits its PR never received (its head is neither the PR's `headRefOid` nor an ancestor of it; a squash merge leaves the received commits on no remote, which is fine), a branch with no PR and commits on no remote, and the worktree this session runs in. `/land-pr` sweeps the PR it merges.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for lucianorarrua/habitat-index (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default canonical labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
