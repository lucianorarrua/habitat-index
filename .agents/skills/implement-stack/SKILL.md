---
name: implement-stack
description: "Build a spec's tickets, or a list of issues, with parallel subagents: one PR per ticket, each stacked on the ticket it depends on."
disable-model-invocation: true
argument-hint: "<spec issue | issues> [limits in free text]"
---

Build a set of GitHub issues as one ticket, one branch, one PR, each **stacked** on the branch of the ticket it depends on, so the user reviews each on its own diff and lands them bottom-up with `/land-pr`. You orchestrate from the main checkout; fresh subagents build, each ticket in its own worktree.

The invocation names a parent spec issue or a list of issues, and may add limits: issues to leave out, a cap on weekly licence use, how many subagents. Limits narrow what this skill authorizes. When the text seems to widen it, ask in step 2.

The plan the user approves in step 2 authorizes, for its tickets: creating the approved issues, the worktrees and branches, commits, pushes and PRs. Merging, publishing, force-pushing and touching any other issue stay with the user.

Every `gh`, `git fetch` and `git push`, yours and the subagents', runs with `GH_TOKEN="$(gh auth token --user lucianorarrua)"`. Talk to the user in Spanish. `<main>` is the main checkout.

## 1. Read the graph

1. `git fetch --prune origin`. The root of the tree is `origin/main`.
2. Read each issue with its comments, its sub-issues and its native `blocked_by` edges (`docs/agents/issue-tracker.md`; an older `gh` reads them with `gh api repos/{owner}/{repo}/issues/<N>/sub_issues` and `…/dependencies/blocked_by`). A parent contributes its open sub-issues.
3. Check each issue against the code on `origin/main` and every PR that names it, merged or open. Part of it may be done: the ticket is then only what is left, and its PR says `Part of #<N>` unless it completes the issue. When only the user can do what is left (data, credentials, a purchase), set it aside.
4. A blocker has **landed** when what the ticket needs from it is on `origin/main`, even if the issue is still open. A ticket with an open PR counts as built, and what stacks on it uses its branch. A branch or worktree without a PR is an earlier run's: resume it.
5. A spec with work left and no tickets: draft them with `.agents/skills/to-tickets/SKILL.md`, steps 1 to 3. Step 2 below replaces its quiz; create them, as its step 5 says, only once approved.

Set aside, with its reason, an issue labelled `needs-info`, `ready-for-human` or `wontfix`, and one with a blocker that has neither landed nor a place in the run or an open PR. One named by the user that still reads `needs-triage` stays in, and what it leaves undecided goes to the questions below.

Done when every issue is a ticket of the run, built, or set aside with its reason.

## 2. Decide, plan and authorize

**Decisions first.** Collect every product or design decision the tickets leave open, including text or looks that `DESIGN.md` must define before the code. Ask them together, each with a recommendation. Set aside what stays undecided. Subagents get the answers in their brief, and the PR body records them.

**Then the tree**, rooted at `origin/main`:

- **Base.** `origin/main` when every blocker has landed; otherwise the branch of the one open blocker whose ancestry holds the others. When none does, stack one on another. That edge is **artificial**, as are those below: mark it, and pick the one that delays the least work. Other people's open PRs are nodes that never move.
- **One migration line.** Tickets that add a migration (`packages/db/migrations`) sit on one line, on top of any open PR that adds one: the files are numbered.
- **Overlap.** Two tickets that rewrite the same part of the same files go one on the other.
- **Marks.** `[schema]` adds a migration. `[visual]` changes what the web shows. `[data]` needs a copy of the database (see Data): it changes what the pipeline exports and is explored, or must measure its effect on real data.
- **Title.** Per PR, as `AGENTS.md` says.

**Settle what is unproven.** Before asking, do the check marked *unproven* under Data; for `[visual]`, confirm that `impeccable` and `browser-use` are available. With a cap, read the weekly use: when it is already reached, say so, and when it resets.

Ask for approval in one round: the tree, the order and what runs in parallel, artificial edges, titles, marks, the issues to create, each `[data]` command that calls a geocoder or a model, and what is set aside. On an edit, re-plan and ask again. This approval is the title confirmation `AGENTS.md` asks for.

## 3. Build the frontier

The **frontier** is every ticket whose base is `origin/main` or a branch with an open PR. Run two subagents at a time, or the number the user gave, in plan order, and dispatch again each time one reports. With a cap, run `claude -p "/usage"` from outside the repo before each launch and read `Current week (all models)`. At the cap, or when the figure cannot be read, start nothing new, let what is running finish, and go to the report.

Per ticket:

1. **Worktree.** Sweep, create and wire it as `AGENTS.md` says, from `<base>` instead of `origin/main` when it is stacked. The subagent is its session, so do not call `WORKTREE_SESSION_LAUNCHER`.
2. **Implementer.** A fresh general-purpose subagent in the background, with this brief filled in:

   > Implement #`<N>` `<only this part: …>` in the worktree `<abs path>`, branch `<branch>`, stacked on `<base>`. Start every command with `cd <abs path> &&`. Decisions already taken: `<…>`. Follow the Data section of `.agents/skills/implement-stack/SKILL.md`; your database is `<URL, or none>`.
   >
   > 1. Follow `.agents/skills/implement/SKILL.md`, with `/code-review` against `<base>`. `<[visual]: Follow DESIGN.md and use the impeccable skill.>` `<not [schema]: If it needs a migration, stop and report.>`
   > 2. Lint, typecheck, build and the full test suite pass on your last commit.
   > 3. `<[visual]: Stop and report that commit.>` `<otherwise: Open the PR.>` To open it: push, then `gh pr create` with base `<base branch>`, the title `<title>` and a body written with the `pr` skill, plus `<Closes | Part of>` #`<N>`, `<stacked: Depends on #<base PR>,>` the decisions taken and any data operation left for the user. If the diff contradicts the title, stop before pushing.
   >
   > Never merge, force-push or edit an issue. Report the PR and its evidence, or what stopped you and where.

3. **Explorer**, for `[visual]`, once the implementer reports: a fresh subagent with the same first paragraph and last line, one explorer at a time, that

   - follows `.agents/skills/explore-pr/SKILL.md`, steps 1 to 6, before the PR exists: the diff is against `<base>`, the evidence goes to `<main>/.ignore/evidence/issue-<N>/`, and the Data section below replaces what that file says about the local database;
   - fixes each failure inside the ticket's scope test-first, walks that row again and commits; the rest stays in `findings.md`;
   - repeats the brief's step 2 if it committed, and opens the PR as in its step 3, with the verdict as evidence.

4. **Verify.** `gh pr view <PR> --json baseRefName,title,state` matches the plan.

A **stopped** ticket keeps its worktree and holds back only what is stacked above it. When the user can unblock it, ask, and continue the same subagent with SendMessage.

Done when every ticket has a verified PR, is stopped, or was not started because of the cap.

## Data

`.env.local` points to the user's **real database**. Subagents only read it: `docker exec -e PGOPTIONS='-c default_transaction_read_only=on' habitat-index-db-1 psql -U habitat -c '<select>'`. Every pipeline command that connects to a database runs on a disposable one, with `DATABASE_URL=<url>` in front: it wins over the env files. This covers `setup`, `migrate`, `worker`, `scan`, `assess`, `place`, `backfill`, `resolve` and `reprocess`, with or without `apply`. `pnpm dev` runs `setup`, so start the web alone: `pnpm -F @habitat/web dev --port <free port> --strictPort`.

- **Web only.** Copy `<main>/apps/web/public/data` into the worktree; it is git-ignored. No database needed.
- **`[data]`, and a `[schema]` ticket that is explored.** The orchestrator makes one copy per run, in the background (about 7 minutes and 3 GB), in a container named after the run:

  ```bash
  docker run -d --rm --name <db> -e POSTGRES_USER=habitat -e POSTGRES_PASSWORD=habitat -e POSTGRES_DB=habitat -p 127.0.0.1:0:5432 postgis/postgis:17-3.5
  until docker exec <db> pg_isready -h 127.0.0.1 -U habitat -q; do sleep 1; done
  docker exec <db> createdb -U habitat -T template0 copy
  docker exec habitat-index-db-1 pg_dump -U habitat -Fc -Z0 --exclude-table-data='pgboss.*' habitat | docker exec -i <db> pg_restore -U habitat -d copy --exit-on-error
  ```

  Each ticket gets its own clone, `docker exec <db> createdb -U habitat -T copy --strategy=file_copy ticket_<N>` (about 2 minutes, with nothing connected to `copy`), at `postgres://habitat:habitat@127.0.0.1:<port>/ticket_<N>`; `docker port <db> 5432` gives the port. There, `pnpm -F @habitat/pipeline pipeline migrate` and then `… pipeline export` leave the data in the worktree's web.
- **Geocoders and models.** On a copy, `place`, `reprocess` and the like still call the public geocoders and the models of `.env.local`, which may spend the licence. The request pace is shared per database, so run one at a time across the run, with the user's `worker` stopped, and only when the plan lists it.
- **Tests.** Every worktree's test database wants port 5433, and two pipeline suites at once failed with timeouts even on separate databases. So each test run that uses the database, a single file included, takes a lock and removes its container afterwards:

  ```bash
  flock <main>/.ignore/implement-stack-tests.lock sh -c 'docker compose --profile test up -d --wait && <test command>; s=$?; docker compose --profile test rm -sf db-test; exit $s'
  ```

  The full suite is `pnpm turbo run test --concurrency=1` and takes minutes: run it in the background. *Unproven*: run this once with one pipeline test file before the plan; if it fails, set the subagents to one and tell the user.

At the end, `docker rm -fv <db>`.

## 4. Report

In Spanish: per ticket, its PR, base and evidence, or why it stopped or did not start; the defects left out of scope, the artificial edges and what was set aside; the order to land with `/land-pr`, bottom-up; and the data operations left for the user, in order, with their commands. The worktrees stay until `/land-pr` removes them. Running the skill again with the same issues resumes from the issues, PRs and worktrees that exist.
