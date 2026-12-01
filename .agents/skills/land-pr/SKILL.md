---
name: land-pr
description: "Squash-merge a reviewed PR into main on GitHub, rebase the PRs stacked on it, clean up its worktree and branch, and close its issue."
disable-model-invocation: true
argument-hint: "<PR>"
---

Merge one pull request into `main`, then leave the stack and the local repo as if the branch never existed. The user invoking this skill with a PR is the authorization to merge that PR, to force-push the rebased branches of the PRs stacked on it, to delete its remote branch, to close and comment on the issue it resolves, to remove its local worktree and branch, and to fast-forward the local `main`; nothing else.

The repo is `lucianorarrua/habitat-index`, under the personal `lucianorarrua` account, which is not the active `gh` account: prefix every `gh` call and every `git fetch`/`git push` with `GH_TOKEN="$(gh auth token --user lucianorarrua)"`. `main` has no branch protection, so the checks below are the only gate: nothing on GitHub stops a bad merge.

Run the git commands from the repo root. Every rebase happens in a worktree of the branch being rebased; the main checkout receives only step 6's fast-forward of `main`.

## 1. Gate

Read the PR: `gh pr view <N> --json number,state,isDraft,baseRefName,headRefName,title,url,mergeable,mergeStateStatus,headRefOid,body,closingIssuesReferences`. Every check below passes, or stop and report which one failed:

- Open, not a draft, base `main`, `mergeable: MERGEABLE`. A PR stacked on another branch lands only after its base has: merge the stack bottom-up.
- Every `Depends on #<M>` line in the body names a PR that reads MERGED (`gh pr view <M> --json state`). A dependency still open means this PR breaks `main` until that one lands.
- `gh pr checks <N>`: every check passes on the current head. A run of a few seconds with no steps is Actions refusing to start, not a pass. **No checks at all** (the repo has no CI yet): tell the user that nothing verified this head on GitHub, and continue only with their answer.
- The title follows the commit-title rules of `AGENTS.md` on `origin/main` (`git show origin/main:AGENTS.md`); without one, Conventional Commits (`type(scope): subject`). When it fails, propose a conforming title and continue only with the user's answer.

**Quote the title in single quotes** in every command, never in double quotes: a backtick or `$` in it would run in the shell. A title that itself contains a `'` goes through a quoted heredoc instead, which keeps every character as text:

```bash
gh api -X PUT repos/lucianorarrua/habitat-index/pulls/<N>/merge -f merge_method=squash -f sha=<headRefOid> \
  -f commit_title="$(cat <<'TITLE'
docs(agents): the developer's flow (#<N>)
TITLE
)"
```

## 2. Merge

1. List the PRs stacked on this one: `gh pr list --base <headRefName> --json number,headRefName`. Deleting the branch closes them, so retarget each to `main` first (`gh pr edit <M> --base main`).
2. Squash-merge, pinned to the head you gated: `gh api -X PUT repos/lucianorarrua/habitat-index/pulls/<N>/merge -f merge_method=squash -f sha=<headRefOid> -f commit_title='<title> (#<N>)'`.
3. Delete the branch: `gh api -X DELETE repos/lucianorarrua/habitat-index/git/refs/heads/<headRefName>` (the repo does not delete merged branches on its own).

## 3. Close the issue

The issues the PR resolves are its `closingIssuesReferences`, plus any `#<M>` the body names as resolved without a closing keyword (`Resolves`, `Implements`, `Part of` does not count). A closing keyword closes the issue on merge; read each one back with `gh issue view <M> --json state`.

- Closed by the merge: `gh issue comment <M> --body 'Merged in #<N> (<merge sha>).'`.
- Still open: `gh issue comment <M> --body 'Merged in #<N> (<merge sha>).'`, then `gh issue close <M>` (`docs/agents/issue-tracker.md`). An issue the PR only partly covers (the body says so, or `Part of #<M>`) stays open: comment, do not close.

## 4. Rebase the stack

The squash gave this PR's commits a new SHA, so each retargeted PR still carries the originals: its diff repeats this PR and its rebase conflicts on every shared file. Drop them by replaying only the PR's own commits, cutting at the newest commit of this PR that the stacked branch contains.

That commit is usually the `headRefOid` you merged. When `git merge-base --is-ancestor <headRefOid> HEAD` fails, this PR's branch was rebased after the other was stacked on it, and the stacked branch still holds the pre-rebase copies: the cut is then the newest commit in `git log origin/main..HEAD` that belongs to this PR (its subject or its issue number matches). Cutting at `headRefOid` there would replay those copies onto the squash.

`git fetch --prune origin`, then for each retargeted PR, with `<new base>` = `origin/main` and `<cut>` as above:

1. **Worktree.** Reuse the worktree that already has the branch checked out (`git worktree list`); otherwise create `.claude/worktrees/rebase-<M>` on it and remove it after the push. A reused worktree is someone's working copy: skip the PR when `git -C <wt> status --porcelain` is not empty.
2. **Preconditions.** Skip the PR unless its `HEAD` equals `origin/<branch>` (no unpushed or missing commits), `git rev-list --merges <cut>..HEAD` is empty (a merge commit needs a manual rebase), and every commit in `git log <cut>..HEAD` belongs to the stacked PR (a wrong cut shows up there as a commit of this PR).
3. **Rebase.** Record `<old tip>` = `HEAD`, then `git -C <wt> rebase --onto <new base> <cut>`. On a conflict, `git rebase --abort` and skip the PR.
4. **Push.** `git -C <wt> push --force-with-lease=<branch>:<old tip> origin <branch>`. CI, when the repo has it, re-runs on the new head: it is the gate for a rebase that applied cleanly.
5. **Cascade.** The PRs whose base is this branch (`gh pr list --base <branch>`) now carry its old commits: repeat these steps for each, with `<new base>` = `origin/<branch>` after a fetch and `<cut>` = `<old tip>`. A skipped PR stops its own cascade.

A skipped PR is reported with the reason and the exact command to finish it by hand.

## 5. Clean up locally

1. The worktree with the merged branch checked out (`git worktree list --porcelain`): `git worktree unlock <path>` if it reads `locked`, then `git worktree remove <path>`. Git refuses a worktree with changes or untracked files: leave it and report the path. Leave it as well when this session runs inside it.
2. Once no worktree has it: `git branch -D <headRefName>` (`-D`, since a squashed branch never reads as merged).

## 6. Update the local main

`git fetch origin`, then bring the local `main` up to `origin/main` by fast-forward only:

- **Checked out in a worktree** (the main checkout, usually; find it with `git worktree list`): `git -C <wt> merge --ff-only origin/main`. Uncommitted changes stay where they are; when an incoming commit touches one of them, git refuses, and you report the files and leave it.
- **Checked out nowhere**: `git fetch origin main:main`.

A local `main` with commits that are not on `origin/main` cannot fast-forward: report its extra commits and leave it as it is.

Done when `gh pr view <N>` reads MERGED, the remote branch is gone, every issue it resolves is closed (or commented, when partly covered), every retargeted PR is rebased or reported, the local worktree and branch are gone or reported, and the local `main` equals `origin/main` or is reported. Report to the user, in Spanish: the merge commit, each issue's state, each retargeted PR with its rebase outcome, what the local cleanup removed or left, and where the local `main` stands.
