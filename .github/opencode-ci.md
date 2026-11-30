# Rules for opencode runs in GitHub Actions

This file is loaded only by `.github/workflows/opencode.yml` (copied from `main` before the PR branch is checked out, then loaded through `OPENCODE_CONFIG_CONTENT`), so these rules apply to `oc` comment runs and not to local sessions. `AGENTS.md` still applies; where they differ for CI, this file wins.

The run has no one watching and stops after 20 minutes. Nobody can answer a question or approve a permission, and reads outside the repository are denied.

- **Start with what's already wrong.** Before taking a new TODO item, look at this PR:
  - Checks: `gh pr checks <number>`. For a failed run, `gh run view <run-id> --log-failed | tail -150`. A run waiting for approval ("action_required") hasn't run: say so in your reply; you can't approve it.
  - Review notes: `gh pr view <number> --comments`, and `gh api repos/{owner}/{repo}/pulls/<number>/comments` for comments on lines. A comment headed **Review** lists problems as checkboxes: unchecked ones come before any new item.
  - Run reports: a comment headed **opencode run failed** (or "was cancelled or timed out") describes an earlier `oc` run that didn't finish: its error, and its unpushed work if any. If it saved work, apply it first (`gh run download <run-id> -n opencode-work && git apply opencode-work.patch`), check it, and continue from it rather than redoing it. If the error was in your own work (a check you ran that failed, a push that was rejected), fix that cause.
  - Fix failing checks and unchecked review points first (one per run if they're big), then reply with which you fixed and which are left. If nothing is wrong, take the next TODO item.
- **Stay in the repository.** Use paths relative to the repository root (`tests/…`, `src/…`). If a read fails, check the path rather than retrying it.
- **One item per run.** Take the single TODO item the comment names. If it names none ("do next todo items"), take the first `[ ]` or `[~]` item in the current plan section. `[~]` means partial, not done: read its note.
- **Watch the clock.** The workflow sets `OPENCODE_RUN_STARTED` to the run's start (Unix seconds). Check the minutes used with `echo $(( ($(date +%s) - OPENCODE_RUN_STARTED) / 60 ))` at the start, before every install or test run, and before every new edit-and-test round. At 12 minutes, stop changing code: finish your reply with what works and what's left, and let the run push. Work still in progress at 20 minutes is lost from the PR (only a patch artifact is kept).
- **Checks.** Always run `npx tsc -b --noEmit` and `npm run test:unit`. Commits pushed from this job don't start the PR's checks on their own: the owner approves that run by hand, so until it passes, browser tests you didn't run yourself haven't run.
- **Browser tests: only the ones that matter, with a time cap.** Never run the whole suite (it takes about 5 minutes and has used up whole runs). Run only the tests you're fixing or just wrote:
  - Install once: `timeout 150 npx playwright install chromium`. Add `--with-deps` only if that reports missing system libraries.
  - Run by name, one worker, with a cap: `timeout 180 npx playwright test tests/<file>.spec.mjs -g "<test name>" --workers=1 --reporter=line 2>&1 | tail -40`.
  - At most two rounds of fix and re-run per run, and only while under 12 minutes (see "Watch the clock"). If a test still fails after that, push what you have, tick `[~]` and say which test fails and what you think the cause is.
  - Say in your reply which browser tests you ran and which you didn't.
- **Tick `[x]` only when a test proves it.** The browser test must fail if the feature is removed or broken: no checks hidden behind `if`, and test what the plan item says (for example, reload the page when the item says "reloading restores"). Because your browser tests haven't run yet (see Checks), tick `[~]` with a note such as "browser test added, not run yet"; the owner changes it to `[x]` once the PR's checks pass.
- **Check real data before relying on it.** Unit tests with hand-made data pass even when the field doesn't exist. Before reading a tile property, an API field or a setting, confirm it exists in real data (for example, decode one real OpenFreeMap tile, as `providers/vectorTilePlaces.ts` does) and say how you checked.
- **Wire up everything you add.** No state that is set and never read, and no prop that is declared but never passed. Search for each new name before you finish.
- **Only commit what the change needs.** Don't commit `package-lock.json` or other lock files (the repo uses `pnpm-lock.yaml`), build output, `test-results/` or screenshots. Check `git status` before you finish.
- **Don't chase slow or hanging commands.** Don't start or kill dev servers (`vite`, `pkill`). If a command runs longer than 2 minutes, stop, push what works and report it.
- **Decide, don't ask.** If something is ambiguous, pick the option that matches `TODO*.md` and `docs/DESIGN.md`, and say what you assumed in your reply.
- **End every reply with "Not done / not checked".** List what the item still lacks, anything left as a placeholder, which tests you couldn't run, and any assumption about data you couldn't confirm. Write "Nothing" only if that's true. The action's commit message is only a one-line summary, so your reply comment is the only record of the gaps.
