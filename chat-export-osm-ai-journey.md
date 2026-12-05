# Chat export: osm-ai-journey (FPTSTUDEN/osm-ai-journey)

Exported 2026-11-30. This is a reconstruction from the orchestrator's working context, not a verbatim transcript: the earliest part of the conversation had already been compressed into a summary before this export, so it is shorter than the later part. No credentials appear in it.

## 1. What the project is

`FPTSTUDEN/osm-ai-journey`: a Vite + React 19 + TypeScript app with a MapLibre map (OpenFreeMap tiles), IndexedDB storage, Wikimedia Commons photos and an optional OpenAI-compatible LLM. Work happens in `/projects/sandbox/mainck`. Working rules agreed during the chat: never print or store the GitHub token; push through the REST API (git fetch/push don't work in the sandbox); animate only `transform` and `opacity`; respect the motion setting; follow `docs/DESIGN.md` and the "Definition of done" in `AGENTS.md`.

## 2. Timeline

### 2.1 Earlier work (from the compressed summary)
- UX mockups, docs and plan -> PR #9 (merged). Map "looks" -> #12, #14 (merged). Animations, divider, PR rename -> #13 (merged). Themed map settings TODO -> #15 (merged).
- Gameplay plan: WASD walking, scenes less rigid than "nearest photo", scene tag chips, "play without the chat" (rule-based alternatives so nothing depends on the LLM), scene control. Two-PR plan: #16 holds the plan, chat-free actions (A) and scene control (B); walk mode (C movement, D hints) comes later as a new PR from `main`.
- The previous agent's scene-control commit (`264bd22`) was mostly unwired and had many bugs; it was rewritten in place (shared `useScene` hook called once in `App.tsx`, rules, banners, search, UTC sunrise/sunset fix, filters, icons, settings, docs). Also added: arrow keys for `SegmentedControl`, a "Definition of done" in `AGENTS.md`, and `docs/DESIGN.md` (product principles, tokens, layout, patterns, checklist).

### 2.2 This session
1. **Broken Commons thumbnails** ("sometimes images still don't load, the arrow doesn't fix it").
   - Cause: Wikimedia now returns HTTP 400 for unserved thumbnail widths (640, 1600). The reload arrow only added a query parameter, so it retried the same URL.
   - Fix (commit `620b1ca` on #16): snap to served widths, 500 px previews, 1920 `iiurlwidth`, cache keys bumped. Checked against real Commons: all 50 gallery and 3 scene images loaded; without the fix the 640 px ones were broken.
   - #16 was merged as `a018be3`.
2. **Walk mode, PR #18 (branch `walk-mode`)**, first commit `740e805`: Walk button in the map header and action row, keyboard walking (W/arrows, Shift, S, A/D at junctions, Esc), status pill, street graph built from the loaded `transportation` tiles (tiles clipped, points joined within 0.5 m, bridges and tunnels respected), snap to nearest street within 150 m, zoom 17.
3. **opencode CI agent (`oc` comments)** went through a long series of fixes. Each was a PR against `main`:
   - #19: stop the run hanging on an "ask" permission (a mistyped path outside the repo waited 19.5 minutes). Rules later moved from `opencode.json` into the workflow (`OPENCODE_CONFIG_CONTENT`) so local sessions and other agents are unaffected.
   - #20: set a git identity (the action's own commit failed with "Author identity unknown" and the whole run's work was lost) and upload unpushed work as an artifact.
   - #21 (made by the user): keep work on timeout, stop the agent running Playwright.
   - #22: tighter CI rules ("tick [x] only when a test proves it", "end with Not done / not checked", check real data, wire everything up, commit only what's needed), copied outside the repo so every branch gets them.
   - #24: the agent can read PR checks and failure logs (`actions: read`, `checks: read`, `GH_TOKEN`).
   - #26: comment on the PR when a run fails; local copy of the opencode action because its "Get opencode version" step failed under GitHub API rate limits.
   - #27: say "timed out" instead of "failed"; fix a post-step error (`actions/cache` post step re-read a file the PR branch didn't have).
   - #28: let the agent run only the browser tests it needs, with a clock (`OPENCODE_RUN_STARTED`); `test-results/` removed from git and ignored.
   - #29: context limit for the model in `opencode.json`, shorter rules, and a workflow step that removes `package-lock.json`, `test-results/` etc. from the agent's commit.
   - #30: throwaway demo PR to test the CI-failure comment live; closed.
   - #31 (merged as `ef5d684`): `.github/opencode_tools.py` with `summary`, `verify-tests`, `ci-failure` and `agent-check`.
   - A GitHub "account suspended" 403 interrupted work briefly; the user resolved it and merged #22.
4. **Reviews of the agent's walk-mode commits on #18.**
   - Six agent commits had real gaps: street names read from a tile layer that has no names, a saved position never passed to the map, a stored walked path never read, tests that passed without the feature, `package-lock.json` committed, ticks marked `[x]` without proof.
   - Fixed in `42cfc01` (names from `transportation_name`, position wiring, chevrons that turn with the map, companion trail, removed lock file) after merging `main` (`196e3f7`). A Review comment on #18 lists what is still open.
   - Later: `1ad4ae7` fixed the hint-card Esc (stale values in the walk session's getters; now read from refs) and tap-to-walk (a click only stored a target, so nothing walked; now `routeBetween` routes from the traveller's position). Merges of `main` into `walk-mode`: `96454fa`, `96362c5`.
5. **Agent diagnosis.** Runs 46393301705, 46395367196, 46412937837 (after #28/#29) and earlier failed runs 46016565046, 46247764995, 46333697692, 46355756993 were analysed from their logs.
6. **Self-diagnosis tooling** (#31). The user asked how the agent could diagnose itself; the answer was to make the diagnostics deterministic and post facts as PR comments the agent already receives in its prompt.

## 3. Findings and decisions

- **Context.** Run 46395367196 read about 250k tokens of source (`MapCanvas.tsx`, 94 KB, read 7 times). `opencode.json` set no model limit, and opencode treats an unknown limit as 0 and never compacts (`overflow.ts`: `context === 0` returns false). NVIDIA's hosted endpoint lists 262K for the model (the model supports 1M). Fix (#29): `limit {context 262144, input 150000, output 32000}`, so compaction starts around 130k tokens. After the fix, run 46412937837 read only one file whole.
- **The agent follows some rules and ignores others.** It follows concrete mid-flow commands (`gh pr checks`, read with offset/limit, targeted `playwright test -g`). It ignored the clock check, reading PR comments (they are already in its prompt) and the gaps-list ending in every run. It also ticked `[x]` without proof and re-committed lock and test-results files. Decision: enforce what matters in the workflow instead of the prompt (clean-up step, summary, CI-failure comment, mutation check).
- **Commits made by the opencode action** use the job token, so CI on them waits for manual approval ("action_required"). Options discussed: the opencode GitHub App, your own app, `workflow_dispatch`, or manual approval. The user chose manual approval for now.
- **Walk mode design:** tap-to-walk routes from the traveller's exact position (either end of either street), re-plans after a graph rebuild, and a walk key takes over from a route. The walk session is created once per walk, so anything it reads later must come from a ref.
- **Flaky test.** `walk mode: edge arrows appear for saved places off-screen` passes 8/8 locally at 2 workers and fails 12/12 at 6 workers: it depends on machine speed. It failed on CI for `fb7c845` and `96362c5` and passed for `96454fa`.
- **Weak test.** The agent's new walked-path assertion (`data-walked-path-length` after Esc) still passes with the agent's fix undone, so it proves nothing. The item was ticked `[x]` although its own note says saving to Walked roads is not built.
- **Mistake made along the way.** An unquoted shell heredoc stripped every backtick span from the body of PR #31; it was repaired by editing the PR body.

## 4. Current state (end of chat)

- `main` is at `ef5d684` (includes #31).
- PR #18 (`walk-mode`) is at `96362c5`: `main` merged in, no conflicts. The `test` check fails only on the flaky edge-arrows test. A "CI failed on `96362c5`" comment from the new workflow step is on the PR.
- Last agent run: 46412937837 (commit `fb7c845`, "Walked path stays on the map after walking stops").

## 5. Open items

1. Fix the flaky edge-arrows test so it doesn't depend on walking speed (for example, place the saved place just past the view edge); proposed, not yet approved. Also make the walked-path assertion fail without the fix and set that item to `[~]`.
2. Still open on #18 (Review comment): tap-to-walk on touch devices and tapping a hint, hint-card buttons not connected to the journey (scene, visit, leg), walked path not kept after stopping or added to Walked roads, no browser test for restoring position on rewind.
3. First live check of `summary` against a real `opencode export` (never run: the CLI doesn't install in the sandbox) and of the `verify-tests` job in Actions.
4. Possible later changes: drop the clock and `gh pr view --comments` rules from `.github/opencode-ci.md` (ignored, partly redundant); turn agent `[x]` ticks into `[~]` automatically until confirmed; add a flaky-test check to `verify-tests`.
5. Split `src/components/MapCanvas.tsx` (94 KB) into smaller files as its own PR: it is the biggest drag on the agent's context.

## 6. Where to look

- Rules for the CI agent: `.github/opencode-ci.md`. Workflows: `.github/workflows/opencode.yml`, `.github/workflows/deploy-pages.yml`. Diagnostics: `.github/opencode_tools.py`. Model config: `opencode.json`.
- Plans and design: `TODO-gameplay.md` (section 4.2 walk mode), `docs/DESIGN.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `AGENTS.md`.
- Sandbox quirks: `node_modules` is sometimes wiped (`npm install --no-audit --no-fund`); the local git store lacks the sprite PNGs, so worktrees fail (use a plain copy); `/tmp` doesn't persist between commands; the local `tests/app.spec.mjs:912` layout test fails by about 1.6 px on fonts and passes on CI.
