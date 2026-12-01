---
name: "Review PR Flow (Light)"
description: The full /review-pr-flow at low effort, for small, non-critical PRs; escalates risky or large PRs to the full flow at medium.
category: Workflow
tags: [workflow, review, pr, light]
argument-hint: "<PR-url-or-number> [issue-url-or-number] [--no-worktree] [--exec-cleared] [--explore | --no-explore] [--video]"
---

Run `/review-pr-flow` at low effort: its stages, gates, worktree and untrusted-code rules all apply unchanged, and only the subagents' reasoning effort drops. The savings come from effort alone, so a PR that needs depth goes to the full flow.

## 1. Escalation check

Read the PR's size and paths, read-only: `GH_TOKEN="$(gh auth token --user lucianorarrua)" gh pr view <PR> --repo lucianorarrua/habitat-index --json files,additions,deletions`. The light flow does not apply when the PR:

- changes more than 40 files or more than 1500 lines (additions plus deletions), lockfiles and generated data files excluded;
- touches how an index or score is calculated (security, housing price, or the cost/security cross), the normalization of a source into the dataset, the link between a data point and its source, how zones without enough data are marked, the database schema or its migrations, a scraper or fetcher of an external source, credentials or secrets handling, or anything published to users as a recommendation.

When one fires, tell the user in one line, in Spanish, which one, recommend `/review-pr-flow` at its default effort, and stop.

## 2. Delegate

Invoke `/review-pr-flow` with the Skill tool, its arguments being `$ARGUMENTS --effort low`. It forwards `--effort` to the session it launches in the worktree, so the whole review runs at low.
