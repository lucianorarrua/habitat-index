---
name: explore-pr
description: "Browser exploratory of a PR's change on the local stack: the issue's acceptance criteria plus edge cases, with screenshots and a findings.md as evidence."
disable-model-invocation: true
argument-hint: "<PR> [#issue] [--video]"
---

Run the PR's change in a real browser and check it the way someone looking for a place to live would: the map, its layers, its zones and the data behind them. This is the reviewer's own look at the change, on top of the code review.

It runs the PR's code, so the tree must have execution cleared (`/review-pr-flow` → *PR code is untrusted*). Inside `/review-pr-flow` this skill runs as the `explore` subagent; standalone, the invoker runs it in the tree that holds the PR branch.

The repo is `lucianorarrua/habitat-index`, under the personal `lucianorarrua` account, which is not the active `gh` account: prefix every `gh` call with `GH_TOKEN="$(gh auth token --user lucianorarrua)"`.

## Inputs

- **PR** number, and the **issue** number: given, or read from the PR body (`Closes #N`, `Fixes #N`).
- **`--video`**: also leave a video of the run (see *Video*). Without it, screenshots only.
- **Evidence dir**, always in the main checkout (a worktree gets deleted), git-ignored: `<main>/.ignore/evidence/pr-<N>-issue-<M>/` with an issue, `<main>/.ignore/evidence/pr-<N>/` without one. `<main>` is `dirname "$(git rev-parse --path-format=absolute --git-common-dir)"`.

## 1. Charter

Read the issue and any spec or parent issue it links (`gh issue view <N> --comments`), the PR description, and the PR diff (`git diff origin/<base>...HEAD`) to learn which screens, layers, endpoints, data sources and calculations moved.

Write the charter at the top of `findings.md` before touching the browser: one row per acceptance criterion, then the edge cases the diff makes plausible. Look for edge cases in these classes:

- **Coverage**: a zone with no data, a zone with too little data, a zone on the edge of the covered area. It must read as "sin datos suficientes", never as a color that suggests a value (`README.md`, honest coverage).
- **Traceability**: from a zone's indicator, the user can reach the source behind it, and the value shown matches the source and the stored data.
- **Values**: the extremes of each index (best and worst zone), ties, the legend and color scale matching the values, formats in Argentine usage (`$ 150.000`, `US$ 200`, `12,5 %`) where the UI shows money or percentages.
- **Map interaction**: zoom in and out, pan, click or hover a zone, toggling and combining layers, filters with zero, one and all results.
- **Error states**: a failing API or tile request, a slow load, a layer that fails while the others load.
- **Navigation and layout**: reload, back button, a deep link straight to a zone or a filtered view, a phone-width viewport.

Done when every acceptance criterion has a row and every class above has either a case or a one-line reason it does not apply.

## 2. Stack

Start the app the way `AGENTS.md` on `origin/main` says (`git show origin/main:AGENTS.md`); without one, the way `README.md` and the manifests say (`package.json` scripts, `Makefile`, `docker-compose.yml`). If you cannot find how to start it, stop and report that.

- **Shared services**: a database or other containers already running locally may be shared by every checkout. Use them as they are; the stack you start is only the app processes, on ports nobody else holds. Do not stop, recreate or reset a container you did not start.
- **Free ports**: pick them with `ss -ltn` and check that no listener is already there. Another checkout's dev servers keep running untouched. Pass the ports through the variables the app reads (the dev server's port, the API base URL the frontend points to).
- **Migrations and data loads**: a PR that adds a migration or a seed is applied to the local database. That is expected; say so in the report. A pipeline or scraper the flow needs runs only against the sources the PR targets, at their documented rate limits; prefer fixtures or cached data the repo ships over hitting a live source.
- **Background jobs**: start a worker only when the diff touches it or the flow under test needs it. If a worker from another checkout is alive and would take the same jobs, **stop and ask the human** before starting yours.

Track the pid and port of every process you start.

## 3. Browser

Drive it with the `browser-use` skill, in your own **headless** Chrome:

- Launch it with a temp profile on a CDP port verified free with `ss -ltnp`, then confirm the listener is your process before attaching. Every other Chrome on the machine belongs to someone: the user's own browser or another session.
- Pass a unique `BU_NAME=<explore-pr-N>` on **every** `browser-use` call, the first one included: the default daemon may be bound to the user's Chrome.
- A map drawn on a canvas (Leaflet, MapLibre, OpenLayers) has no DOM node per zone. Reach a zone by its coordinates: ask the map library for the screen point of a known coordinate (`map.project` / `latLngToContainerPoint`) through `js(...)`, then click there. Wait for tiles and layers to finish loading (the library's `idle` / `load` event) before a screenshot.
- Custom select or menu components that ignore plain clicks (Radix and similar): open the trigger and pick the `[role=option]` / `[role=menuitem]` with a synthetic `pointerdown` → `pointerup` → `click` sequence (`PointerEvent` with `pointerType: 'mouse'`, `button: 0`, coordinates inside the element), and re-query the DOM between clicks.
- When a screen is ambiguous, confirm the outcome on the backend with a read: the API response, a query against the local database, or the data file the layer loads.

### Video

With `--video`, call `start_recording("pr-<N>", title="PR #<N> <#issue>")` before the first charter row and keep the directory it returns; call `stop_recording()` after the last one. The recorder saves one frame per screen-changing helper (`goto_url`, `click_at_xy`, `type_text`, `wait`, …) and none for `js(...)`, so after an interaction driven through `js(...)`, such as a map click or a custom select pick, call `wait(0.5)` to put the result on film. Then encode the frames as they are, uncut and unedited:

```bash
ffmpeg -framerate 1 -i <recording-dir>/%04d.jpg -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libx264 -pix_fmt yuv420p <evidence-dir>/exploratory.mp4
```

The video is extra evidence; every charter row still gets its screenshot.

## 4. Execute

Walk the charter row by row and give each a result: **pass**, **fail** or **blocked** (with what blocked it). Take a screenshot for every result and save it to the evidence dir as `NN-<slug>.png`, numbered in charter order. A **fail** gets a severity (critical / major / minor), the steps to reproduce, the expected and the observed result, and the likely `file:line` in the diff, so it can be fixed like a review finding. A defect outside the issue's scope is still recorded, marked as such.

Done when every charter row has a result and its evidence file.

## 5. Teardown

Stop every process you started, by the pid you tracked and only after `readlink /proc/<pid>/cwd` confirms it is under your tree (`pkill -f` on a path also matches other sessions' processes). Close your Chrome and delete its temp profile. Leave the data you created in place and list it in `findings.md`.

## 6. findings.md

In the evidence dir, in the language the PR is written in (unless `AGENTS.md` says otherwise):

```markdown
# Exploratory — PR #<N> (#<issue>)

Commit `<short sha>` · <YYYY-MM-DD> · app :<port> · api :<port or none> · migration/seed applied <name/none> · video <exploratory.mp4/none>

## Verdict

<pass / defects found / blocked>: <one sentence>

## Acceptance criteria

| #   | Criterion | Result | Evidence |
| --- | --------- | ------ | -------- |

## Edge cases

| Case | Result | Evidence |
| ---- | ------ | -------- |

## Defects

### D1 — <title>

Severity · Steps · Expected · Observed · Likely file:line · Evidence · In issue scope: yes/no

## Not covered

<what was left out and why>

## Data created

<rows, files, loads created in the local database or data dirs>
```

## 7. Report and publish

Report to the invoker **in Spanish**: the verdict, each defect in one line, what was blocked, and the evidence dir path.

Publishing is a side effect: only with the human's explicit yes (inside `/review-pr-flow`, the main session asks and relays the answer). It is one PR comment, in the language of `findings.md`, written for the PR author: `## AI Exploratory Test`, the verdict, the acceptance-criteria and edge-case tables, then each defect with its steps, expected and observed result. Post it with `gh pr comment <N> --body-file <tmp file>`; the evidence dir and its files are never uploaded or linked. `gh` cannot attach images, so the Evidence column carries the screenshot names and the comment ends with "Screenshots are held locally by the reviewer."
