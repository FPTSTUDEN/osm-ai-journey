# Rules for opencode runs in GitHub Actions

Loaded only by `.github/workflows/opencode.yml`, so these apply to `oc` comment runs and not to local sessions. `AGENTS.md` still applies; where they differ for CI, this file wins. The run stops after 20 minutes, nobody can answer a question, and reads outside the repository are denied (use paths relative to the repository root).

## First, every run
1. **Clock.** `echo $(( ($(date +%s) - OPENCODE_RUN_STARTED) / 60 ))` prints the minutes used. Run it now, before every install or test run, and before each new edit-and-test round. At 12 minutes stop changing code and write your reply: work still in progress at 20 minutes is lost.
2. **What's already wrong.** Run `gh pr view <number> --comments` and `gh pr checks <number>` (for a failed run: `gh run view <run-id> --log-failed | tail -150`). Then:
   - A comment headed **Review** lists problems as checkboxes. Fix the unchecked ones first.
   - A comment headed **opencode run failed** or **timed out** means an earlier run didn't finish. If it saved work, apply it (`gh run download <run-id> -n opencode-work && git apply opencode-work.patch`), check it, and continue from it.
   - Comments written by the workflow (they are in your prompt, no `gh` call needed): **Run summary** is what your last run did, with the context size and anything that needs a look. **CI failed on …** names the failing step, the failing tests and the first lines of each error. **Test check** lists tests you added that still pass without your change: they prove nothing, so make them fail without it. Fix what these list before anything new.
   - A check shown as "action_required" hasn't run. Say so; you can't approve it.
   - Only when nothing is wrong: if the triggering comment says only "next" or "continue" (nothing else), resume the current sub-section — work through its `[~]` items first (finish them: write the missing browser test, run it, tick `[x]` or explain why it can't be proven), then its `[ ]` items, in document order. If every item in the sub-section is `[x]` or permanently `[~]`, move to the first `[~]` or `[ ]` item in the next sub-section. Otherwise, take the item the comment names, or the first `[~]` or `[ ]` item in the named section of the plan. Work through as many items as the clock allows before 12 minutes; don't stop at one.

## While working
- **Read less.** Never read a whole file over 300 lines. Use `grep -n` to find the lines, then Read with `offset` and `limit` (about 80 lines), and don't re-read a file after editing it. The big ones: `src/components/MapCanvas.tsx`, `TODO-gameplay.md`, `src/App.tsx`, `src/components/StoryPanels.tsx`, `src/components/mapWalk.ts`, `src/components/mapOverlays.ts`, `src/components/mapVisitedMarkers.ts`, `tests/gameplay.spec.mjs`, `tests/unit.test.ts`.
- **Real data.** Before relying on a tile property, an API field or a setting, check that it exists in real data (for example, decode one real OpenFreeMap tile) and say how you checked.
- **Wire up what you add.** No state that is set and never read, no prop that is declared and never passed.
- **No slow commands.** Don't start dev servers (`vite`, `pkill`). If a command runs over 2 minutes, stop, push what works and report it.
- **Decide, don't ask.** Pick the option that matches `TODO*.md` and `docs/DESIGN.md`, and say what you assumed.

## Checks
- Always run `npx tsc -b --noEmit` and `npm run test:unit`.
- Browser tests: only before 12 minutes, and always by name — never run the whole suite or a whole file. Dependencies and Playwright are already installed — do not run `npm install`, `pnpm install` or `playwright install`. Run with `timeout 180 npx playwright test tests/<file>.spec.mjs -g "<test name>" --workers=1 --reporter=line 2>&1 | tail -40`. Use this to: (a) run any existing test that proves a `[~]` item, (b) run a test you just wrote or fixed. At most two fix rounds per test.
- Commits from this job don't start the PR's checks on their own; the owner approves that run. Until it passes, anything you didn't run yourself hasn't run.
- **Ticks.** `[x]` only when a browser test you ran here passes and would fail without the feature (no checks hidden behind `if`; test what the item says, for example reload the page when it says "reloading restores"). Otherwise `[~]` with a note such as "browser test added, not run yet".
- Don't commit `package-lock.json`, other lock files, `test-results/`, build output or screenshots. The workflow removes them with a follow-up commit and a comment.

## Your reply
Before replying run `python3 .github/opencode_tools.py agent-check` (skip it if the file isn't there): it prints the minutes used, files that mustn't be committed, items you ticked `[x]` and the tests you changed. Use what it shows. End with **Not done / not checked**: what the item still lacks, placeholders, tests you didn't run, and assumptions about data. Write "Nothing" only if that's true. The commit message is a one-line summary, so this list is the only record of the gaps.
