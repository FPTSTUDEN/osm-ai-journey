# Repository Agent Instructions

## Design

- Before planning or building any UX or UI work, read [`docs/DESIGN.md`](docs/DESIGN.md). It holds the product's principles, visual language, layout contract and reusable patterns.
- Every UX item you add to a `TODO*.md` file answers the checklist in `docs/DESIGN.md` section 6. If a feature needs a pattern that isn't listed there, add it to that file in the same change.

## Commits

- Keep commit messages concise and natural. For substantial changes, use a short `What I wanted:` section to summarize the user's goals or decisions discussed in the conversation. Focus on intent and constraints, not implementation details; skip the section for small changes.
- Use the repository owner's GitHub identity as the commit author: `FPTSTUDEN <126749897+FPTSTUDEN@users.noreply.github.com>`.
- Include the OpenCode agent as a co-author on commits:
  `Co-authored-by: opencode-agent[bot] <opencode-agent[bot]@users.noreply.github.com>`.

## Definition of done

A feature is done when it works in the running app, not when its code exists. Before committing feature work:

- **Wire it up.** Every new function, hook and component is used by the app. Don't commit placeholders that look finished, such as hard-coded text, empty handlers (`() => {}`) or lists that are never filled. If something has to wait, leave it out of the UI, or show it disabled with a note saying why.
- **One source of truth.** Shared state lives in one place, usually a hook called once in `App.tsx`, and components get its result as props. Don't call the same stateful hook from several components.
- **Check it in a browser.** Run the app, use the feature as a user would, and look at it on desktop (1440×900) and phone (390×844). Mock network calls in tests (`page.route`), not the app's own logic.
- **Test it through the UI.** Each feature gets at least one Playwright test that clicks through it and checks what the user sees or what gets saved. Unit tests for pure functions are good too, but they don't replace this: a function can pass its tests and never be called.
- **Use realistic test data,** such as Commons dates (`2024:05:01 22:10:00`), real coordinates and other time zones, so parsing and time-zone bugs show up.
- **Run the checks:** `tsc -b --noEmit`, `npm run test:unit`, the build, and the browser tests. Say which failures already happened before your change.
- **Tick the plan honestly.** In `TODO*.md`, mark an item `[x]` only after checking it in the browser. Use `[~]` with a short note for anything partial, and leave `[ ]` for anything not started.
- **Report gaps.** In the commit message or the PR description, list what isn't built, any placeholders, and anything you couldn't check.
- **Keep tasks small.** Take one subsection of the plan at a time, and finish it (wired up, tested, ticked) before starting the next.

## Running in CI (`oc` comments)

The opencode workflow runs with no one watching and stops after 20 minutes. Nobody can answer a question or approve a permission there, so:

- **Stay in the repository.** Use paths relative to the repository root (`tests/…`, `src/…`). Paths outside it are denied; if a read fails, check the path rather than retrying it.
- **One item per run.** Take the single TODO item the comment names. If it names none ("do next todo items"), take the first `[ ]` or `[~]` item in the current plan section. `[~]` means partial, not done: read its note.
- **Budget the time.** Aim to commit and push by about 12 minutes in. If the item is bigger than that, push the part that works (wired up, ticked `[~]` with a note) and list the rest in your reply.
- **Checks in CI.** Run `npx tsc -b --noEmit` and `npm run test:unit`. Browsers aren't installed on the runner, so skip the Playwright suite and say so in your reply; the PR's own checks and a local run cover it.
- **Don't ask, decide.** If something is ambiguous, pick the option that matches `TODO*.md` and `docs/DESIGN.md`, and say what you assumed in your reply.
