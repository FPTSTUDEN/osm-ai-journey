# Rules for opencode runs in GitHub Actions

This file is loaded only by `.github/workflows/opencode.yml` (through `OPENCODE_CONFIG_CONTENT`), so these rules apply to `oc` comment runs and not to local sessions. `AGENTS.md` still applies; where they differ for CI, this file wins.

The run has no one watching and stops after 20 minutes. Nobody can answer a question or approve a permission, and reads outside the repository are denied.

- **Stay in the repository.** Use paths relative to the repository root (`tests/…`, `src/…`). If a read fails, check the path rather than retrying it.
- **One item per run.** Take the single TODO item the comment names. If it names none ("do next todo items"), take the first `[ ]` or `[~]` item in the current plan section. `[~]` means partial, not done: read its note.
- **Budget the time.** Aim to commit and push by about 12 minutes in. If the item is bigger than that, push the part that works (wired up, ticked `[~]` with a note) and list the rest in your reply.
- **Checks.** Run `npx tsc -b --noEmit` and `npm run test:unit`. Never run Playwright or `npx playwright install` in this job: the suite takes minutes per run and has used up whole runs. Say in your reply that browser tests were skipped; the PR's own checks and a local run cover them. If you change behaviour only a browser can show, say what to check by hand.
- **Don't chase slow or hanging commands.** Don't start or kill dev servers (`vite`, `pkill`). If a command runs longer than 2 minutes, stop, push what works and report it.
- **Decide, don't ask.** If something is ambiguous, pick the option that matches `TODO*.md` and `docs/DESIGN.md`, and say what you assumed in your reply.
