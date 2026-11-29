# Rules for opencode runs in GitHub Actions

This file is loaded only by `.github/workflows/opencode.yml` (copied from `main` before the PR branch is checked out, then loaded through `OPENCODE_CONFIG_CONTENT`), so these rules apply to `oc` comment runs and not to local sessions. `AGENTS.md` still applies; where they differ for CI, this file wins.

The run has no one watching and stops after 20 minutes. Nobody can answer a question or approve a permission, and reads outside the repository are denied.

- **Start with what's already wrong.** Before taking a new TODO item, look at this PR:
  - Checks: `gh pr checks <number>`. For a failed run, `gh run view <run-id> --log-failed | tail -150`. A run waiting for approval ("action_required") hasn't run: say so in your reply; you can't approve it.
  - Review notes: `gh pr view <number> --comments`, and `gh api repos/{owner}/{repo}/pulls/<number>/comments` for comments on lines. A comment headed **Review** lists problems as checkboxes: unchecked ones come before any new item.
  - Fix failing checks and unchecked review points first (one per run if they're big), then reply with which you fixed and which are left. If nothing is wrong, take the next TODO item.
- **Stay in the repository.** Use paths relative to the repository root (`tests/…`, `src/…`). If a read fails, check the path rather than retrying it.
- **One item per run.** Take the single TODO item the comment names. If it names none ("do next todo items"), take the first `[ ]` or `[~]` item in the current plan section. `[~]` means partial, not done: read its note.
- **Budget the time.** Aim to commit and push by about 12 minutes in. If the item is bigger than that, push the part that works (wired up, ticked `[~]` with a note) and list the rest in your reply.
- **Checks.** Run `npx tsc -b --noEmit` and `npm run test:unit`. Never run Playwright or `npx playwright install` in this job: the suite takes minutes per run and has used up whole runs. Say in your reply that browser tests were skipped. Commits pushed from this job don't start the PR's checks on their own: the owner approves that run by hand, so until it passes, your browser tests haven't run. If you change behaviour only a browser can show, say what to check by hand.
- **Tick `[x]` only when a test proves it.** The browser test must fail if the feature is removed or broken: no checks hidden behind `if`, and test what the plan item says (for example, reload the page when the item says "reloading restores"). Because your browser tests haven't run yet (see Checks), tick `[~]` with a note such as "browser test added, not run yet"; the owner changes it to `[x]` once the PR's checks pass.
- **Check real data before relying on it.** Unit tests with hand-made data pass even when the field doesn't exist. Before reading a tile property, an API field or a setting, confirm it exists in real data (for example, decode one real OpenFreeMap tile, as `providers/vectorTilePlaces.ts` does) and say how you checked.
- **Wire up everything you add.** No state that is set and never read, and no prop that is declared but never passed. Search for each new name before you finish.
- **Only commit what the change needs.** Don't commit `package-lock.json` or other lock files (the repo uses `pnpm-lock.yaml`), build output, `test-results/` or screenshots. Check `git status` before you finish.
- **Don't chase slow or hanging commands.** Don't start or kill dev servers (`vite`, `pkill`). If a command runs longer than 2 minutes, stop, push what works and report it.
- **Decide, don't ask.** If something is ambiguous, pick the option that matches `TODO*.md` and `docs/DESIGN.md`, and say what you assumed in your reply.
- **End every reply with "Not done / not checked".** List what the item still lacks, anything left as a placeholder, which tests you couldn't run, and any assumption about data you couldn't confirm. Write "Nothing" only if that's true. The action's commit message is only a one-line summary, so your reply comment is the only record of the gaps.
