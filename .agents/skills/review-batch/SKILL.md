---
name: review-batch
description: "Propose the next batch of PRs to review (independent PRs on main in parallel, or one stack), launch a /review-pr-flow session for each, and land each one when its session reports its flow ended."
disable-model-invocation: true
argument-hint: "[PRs] [instructions in free text]"
---

Coordinate several `/review-pr-flow` reviews from this session, which is the **coordinator**, and land them afterwards. Neither `/review-pr-flow` nor `/land-pr` changes: this skill decides the batch, adds rules to each review session's launch prompt, and adds checks before each land. Everything addressed to the user is in Spanish. Prefix every `gh`, `git fetch` and `git push` with `GH_TOKEN="$(gh auth token --user lucianorarrua)"`. `<main>` is the main checkout.

**Every per-PR report to the user is a table**, one row per PR, with the columns `PR` · `Issue` · `Tema` (the issue's title, shortened to a few words) · the step's status column · the step's facts column. Each step below names its last two columns.

The user invoking it authorizes, for the batch the user confirms in step 1: removing the worktree that holds each PR's branch, under the conditions of step 2, each PR's Stage 0, the rebases and `git push --force-with-lease` the review sessions run on their own branches, and each `/land-pr`, started when that PR's session reports its flow ended. Nothing else.

Free text after the PRs is instructions: what names a PR goes in that session's launch prompt, the rest in every session's, and you follow what concerns your own steps. It can narrow what this skill authorizes, never widen it.

## 1. Pick the batch

PRs given as arguments are the batch; skip to the mode check at the end of this step. Otherwise propose one:

1. `git fetch origin` and `gh pr list --state open --json number,title,baseRefName,headRefName,isDraft,body`.
2. Set aside, each with its reason: drafts, a PR whose review is in flight (`git worktree list` shows `.claude/worktrees/review-<N>`, or a session in `ListAgents` is busy reviewing it), and a PR whose `Depends on #<M>` names an open PR other than those below it in its stack.
3. **Stacks**: follow base → head links. A stack is a chain rooted on a PR whose base is `main`; list it bottom-up. When two PRs share a base above `main`, each branch makes its own chain and a batch takes one: the other branch waits for a later batch, already rebased by `/land-pr`.
4. **Parallel batch**: the PRs whose base is `main` (a stack's root included, its upper PRs not), keeping only those whose changed files (`git diff --name-only origin/main...origin/<head>`) overlap neither each other nor a PR set aside as in flight. On an overlap, keep the older PR and name the one left out.
5. AskUserQuestion: one option per candidate batch (the parallel batch first when it has two or more PRs, then each chain), each naming its PRs, issues and the reason for every PR left out.

**Mode check**: every PR's base is `main` and no two share a file → *parallel*. The PRs form one chain → *stack*. Anything else: tell the user which PRs break it and stop.

## 2. Launch

**Free the branch** right before each PR's Stage 0. `/implement-stack` leaves a worktree per PR (`.claude/worktrees/<type>-<issue>-<slug>`), and git refuses to open its branch again in `review-<PR>`. After a `git fetch origin`, find the worktree that holds the branch in `git worktree list`. Run `git worktree remove <path>`, keeping the branch, when all three hold:

- `git status --porcelain` is empty there;
- its `HEAD` equals `origin/<branch>`;
- no session uses it: none in `ListAgents` works on that PR or its issue, and no `claude` process has its `/proc/<pid>/cwd` inside.

Otherwise leave the worktree as it is, leave the PR out of the batch (in stack mode, with the PRs above it) and tell the user which condition failed. Never review in that worktree: its `.env.local` is a symlink to the main checkout's, which points to the real database.

Spawn one Stage 0 subagent per PR **inside the launch window** (*Workstation budget* below), the PRs launched together in one message, each following Stage 0 of `.claude/commands/review-pr-flow.md` with its briefing block, plus:

- `git fetch` and `git worktree add` can hit a lock held by a sibling subagent: wait about 5 s and retry, up to 5 times, and never delete a lock file.
- The launch prompt is `/review-pr-flow <PR> [<ISSUE>]`, then: *"The user authorizes the rebase and the flow's single final `git push --force-with-lease` of this branch."* Append the **coordinator rules** below and, in stack mode, the **stack rules**, filled in for that PR.
- In stack mode, Stage 0's sensitive-path check diffs against the PR's base: `git diff --name-only origin/<base>...origin/<head>`.

An execution gate a subagent holds goes to the user as `/review-pr-flow` describes. Then report the table: `Sesión` (launched, or why not) and `Para sus gates` (behind its base, explore candidate, video).

A message to another session can be held until the user approves it in that session's terminal. Tell the user when you send one, and never count it as delivered.

### Workstation budget

Every review session builds, typechecks and tests on the user's workstation (16 cores, 37 GB, 8 GB swap). In another repo, four sessions launched at once froze it into a hard reboot.

- **Launch window: at most three live review sessions.** In stack mode they are the lowest three unlanded PRs; launch the bottom two first and the third once the admission check passes. A further PR is launched when one of the three ends its flow, so its review overlaps the landing of the PR below.
- **Admission check before every launch**: `.agents/skills/review-batch/scripts/workstation check`. On `WAIT`, do not launch, and retry when the monitor reports recovery.
- **Resource monitor for the whole batch**: arm a `Monitor` on `.agents/skills/review-batch/scripts/workstation watch` with the longest timeout, and re-arm it on expiry without telling the user. On an `ALARM`, grant no slot and launch nothing, tell the user in one line, and ask the session holding the test slot what it runs; resume on `RECOVERED`.
- **Test slot**: one heavy run at a time across the batch, heavy being any test run that uses the test database (port 5433), a single file included. Your own runs in step 3 take it too. It is granted through the coordinator rule below, in arrival order, separately from the exploratory slot.

Your own session name is the first line of `ListAgents` (*"This session is …"*): it is `<coordinator>` below.

### Coordinator rules

> The coordinator of this review batch is `<coordinator>`. Send it a message (`SendMessage`) only at these points, each one a few lines that say what happened and what is next, never routine progress:
> - exploratory: the local app stack is shared, so one exploratory runs at a time. Ask `<coordinator>` before starting the app, and tell it when you are done and what you left running;
> - test slot: the review sessions share one workstation, so one heavy run goes at a time. Ask `<coordinator>` before any test run that uses the test database (port 5433), a single file included, wait for its grant, and tell it pass or fail when done, which releases the slot. Run it with the lock command under *Tests* in the Data section (below), since sessions outside this batch use that database too. Everything else needs no slot;
> - the flow ends: the final push's old and new SHA, what you published on the PR, and anything left open outside it.
> The Data section is the one in `git show origin/main:.agents/skills/implement-stack/SKILL.md`. Follow it wherever the flow or `explore-pr` touches a database: the real one, which `.env.local` points to, is only read. To explore the web, copying `<main>/apps/web/public/data` into your worktree and starting the web alone, with the command that section gives, is enough; never `pnpm dev`, which writes to the real database.
> The full validation gate is `pnpm lint`, `pnpm typecheck`, the full suite with the lock command, and `pnpm build`.
> Put these rules in the prompt of every subagent that runs tests or the app.
> A message to another session that already has `<coordinator>` in copy counts as the report.
> The push this prompt authorizes is never a gate, but it is one push, the flow's last step: the rebase and the fix commits stay local until the fixes, the full validation gate and the exploratory are done. Do not ask about removing the worktree at the end: the coordinator's `/land-pr` removes it.

### Stack rules

> This PR is part of the stack `<root> ← … ← <top>` (bottom-up); each PR's review runs in its own `review-<N>` session (find the full name with `ListAgents`). The coordinator is `<coordinator>`. At most three sessions of the stack run at a time: a session above that `ListAgents` does not list has not started yet, so send what is meant for it to `<coordinator>` alone, which hands it over at launch.
> - Your base is `origin/<base>`, not `main`: Stage 0's sensitive-path check, Stage 1's rebase and the code-review fixed point all use it, so the review covers only this PR's diff. (The root's base is `main`.)
> - **Rebase onto your base once**, when the session below says its flow ended (its final head SHA). A push below before that is noted, not rebased onto: keep reviewing and fixing on the base you have. Rebase earlier only when a message says the change touches something this PR builds on and your next step needs it. Each rebase is `git rebase --onto origin/<base> <old base tip>`, where `<old base tip>` is the newest commit of the base PR this branch contains, never the base's current head; then re-check your findings on the files the base change touched. The full validation gate re-runs once, before your next push, not after each rebase.
> - **When your base lands**, `/land-pr` deletes its branch and retargets your PR to `main`: from then on `origin/<base>` in these rules reads `origin/main`. You learn it from `<coordinator>`'s message, or from `origin/<base>` being gone after a fetch. When `git log origin/main..HEAD` still lists commits of the base PR, run `git rebase --onto origin/main <old base tip>` yourself before your next push; when it lists only yours, `/land-pr` already rebased your worktree.
> - Before each gate (review, publish, commit/push), `git fetch --prune origin`: the safety net for a message that was not delivered.
> - Fixes are pushed bottom-up: hold every push, a pre-authorized one included, until the session below says its flow ended and you have rebased onto that head. Commit meanwhile; push after the rebase and the full validation gate.
> - A finding whose cause is in a lower PR's code is fixed there: send it to that PR's session with file:line.
> - A fix that ripples into the PRs above is still made here: carrying it up is what these rules are for. Never recommend deferring, documenting or a follow-up issue because of the stack. When a PR above already replaces that code, the fix goes there instead: send it to that session with file:line.
> - Message the affected sessions (`SendMessage`), with `<coordinator>` in copy, when:
>   - you push to your branch: every session above, with the old and new SHA;
>   - a fix or a (B) decision changes something the PRs above build on (an exported type or schema, an endpoint or event shape, a component's props, a migration, visible copy): every session above, with what changed and where;
>   - a defect's cause is below: that session, with file:line;
>   - your flow ends: the session right above, with the final head SHA, which unblocks its rebase and its push.
>   Each message says what changed, the SHA, and what the receiver does. A finding confined to your own PR sends nothing.
> - A message can be held until the user approves it in the receiver's terminal: never count it as delivered. The fetch before each gate is the safety net for pushes.

While the sessions run, answer the exploratory turns in arrival order and relay to the user each message you receive, in one line.

## 3. Land

A session's flow-end message is the go to land its PR: wait for that push's checks (a PR that changes only paths CI ignores has none), then land, without asking the user whether the session finished. Land one PR at a time: in parallel mode in arrival order, in stack mode bottom-up. Before each `/land-pr`, on that PR's review worktree:

1. **Finished.** `git status --porcelain` is empty and `HEAD` equals `origin/<branch>`. Otherwise the session has not finished: tell the user and skip this PR (in stack mode, stop the stack there).
2. **Fresh green.** When `main` gained commits after the PR's last CI run and any of them changes a path CI does not ignore (`paths-ignore` in `.github/workflows/ci.yml`), the green may be stale: two PRs can clash on types without sharing a file. Verify the combined tree in the review worktree: `git merge --no-commit --no-ff origin/main`, the full validation gate of the coordinator rules, then `git merge --abort`. When one fails, show the user the cause and wait for their call before fixing anything. With execution not cleared for that PR, ask the user instead. A PR that changes only ignored paths has no green to refresh: skip this check.
3. **Land.** Follow `.agents/skills/land-pr/SKILL.md` for the PR, its question to the user about a PR with no checks included. In stack mode its cascade rebases the PRs above in their review worktrees and CI re-runs on each new head, and the next PR's land waits for it to pass. A PR the cascade skips on a rebase conflict stops there with everything above it: launch and land none of them, and tell the user, with the command `/land-pr` gives to finish the rebase. One it skips because its session still holds uncommitted or unpushed work does not stop: that session rebases itself. After each land, message the session right above that its base landed, with the merge SHA and whether the cascade rebased it.

Report the table: `Resultado` (merged with its commit, or skipped) and `Detalle` (issue state and rebased PRs, or the skip reason and what finishes it).
