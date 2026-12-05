> the changes in around 20 minutes are pretty small, and we have artifacts already, should the work have an option to be picked up and continue (optional commit if completed feature/fix) instead of commit directly, thoughts

Yes, but I wouldn't let the agent decide when work is ready. Its record is poor on this: it ticked `[x]` on a test that passed without its fix, committed stray lock files, and pushed test assertions it never ran (`aeca1b9`, red CI). A deterministic gate should decide instead, and the agent's "done" would only be a hint.

**Why it's worth doing**
- **Commit behavior:** the action commits and pushes whenever the tree is dirty, so every small, unchecked step lands on the PR branch. #18 is 26 commits ahead, with a red check from half-done work.
- **A gate fits what we built:** `verify-tests` already checks changed tests with and without the change, and we have the artifact for failed runs. Both extend naturally to "not finished yet".
- **Continuing from saved work:** this saves the 5 minutes a run spends re-reading. A branch holding the unfinished work is better than the artifact for this. The artifact expires after 7 days, needs a manual download, and breaks when the PR branch moves.

**How I'd build it**
1. **Stage, don't push.** The workflow sets the checkout's push URL to a local bare repo, so the action's own `git push` lands there instead of on the PR. The agent doesn't change. This relies on the action using a plain `git push`, which is what its source does, but I haven't run it live.
2. **Gate job after the agent**, with its own time budget:
   - `tsc` and unit tests;
   - the changed browser tests, with and without the change;
   - no stray files;
   - ticks without a passing test turned into `[~]`.
3. **Land or park.**
   - **Pass:** push the staged commits to the PR branch as one commit, with the agent's reply, including "Not done / not checked", in the commit body. That also fixes the one-line commit messages.
   - **Fail:** push to `opencode/wip/pr-18` and comment what failed.
4. **Pick up.** The next `oc` run starts from the WIP merged onto the PR head, and the Run summary comment gets a short "handoff" with what's done and what fails.
5. **Optional WIP flag.** The agent can say WIP to hold back a change that would otherwise pass. It can't force a change through.

**Costs and risks**
- **Delay:** work appears on the PR 5 to 8 minutes later, and progress shows only in the comment and the WIP branch.
- **Branch drift:** if you push to the PR branch meanwhile, the WIP has to merge. A conflict means parking it and commenting.
- **Strictness:** if the gate is too strict, everything gets parked. The flaky edge-arrows test would block the work forever, so the gate should check only the changed tests, not the whole suite.
- **Testing in Actions:** it adds two jobs that I can only test partly outside Actions, as with `summary`.
- **Side benefit:** the gate runs before landing, so the manual CI approval step matters less.

**Cheaper options:** squash-merging the PR hides the commit noise but not the red or wrong commits. Keeping direct commits and auto-downgrading `[x]` ticks fixes over-claiming only.

I'd build steps 1–3 first, since that's what keeps the PR branch trustworthy, and the handoff after. Before any of it, I'd prototype the staging push in a scratch repo, then try it with one real `oc` comment. Do you want me to start with that?

> what about simply agent picking where it left off and decide whether it should commit cleanly to the pr, tests are run on commit only, to reduce excessive browser tests? thoughts

Before answering, I want to check one mechanism I'm about to rely on: that a plain `git push` can be redirected to another branch by git config alone.

Your simplification is mostly right. I'd keep the agent from handling the commit mechanics, and I'd keep the test gate outside the agent's 20 minutes.

**Tests only at commit time: yes.** The runs that timed out did so because they ran browser tests repeatedly, three full "walk mode" runs in one case. If browser tests run only at the commit gate, a run that parks its work needs none.

**Agent picks up and decides whether to commit: partly.** The agent should propose, and the workflow should do the rest. Three things make the agent doing it directly shaky:
- **Not committing is hard.** The action commits and pushes whenever the tree is dirty at the end of the run. For the agent to skip a commit, it would have to save the work to a branch itself and leave a clean tree. If it forgets, the half-done work lands on the PR anyway.
- **Its judgement is unreliable.** It over-ticked `[x]` and pushed weak tests (`fb7c845`), so "decide if it's ready" would often come out as "commit".
- **The gate would eat its budget.** Running the browser tests inside the agent's 20 minutes is what caused the timeouts. A separate job has its own time limit.

**A simpler way to do it.** I just checked that git config alone can redirect a plain `git push`:
- **Redirect the push:** setting `remote.origin.push` to `refs/heads/feat:refs/heads/opencode/wip/feat` makes the action's own push land on `opencode/wip/feat`. The PR branch stays untouched, and the agent doesn't change. This needs no staging repo from my earlier idea. I tested it in a scratch repo, not with the real action.
- **Agent signals intent:** it ends its reply with `Status: ready` or `Status: wip`.
- **Workflow decides:**
  - **wip:** nothing more runs, no browsers. The work stays on the WIP branch, and the next run starts from it.
  - **ready:** one job runs `tsc`, the unit tests, the changed browser tests with and without the change, and the stray-file check. If all pass, the workflow lands the work on the PR branch as one commit with the agent's reply in the body. If anything fails, it stays on the WIP branch and a comment says what failed.
- **Pick up:** the next run starts from the WIP merged onto the PR head. Its "Run summary" comment gets a short handoff of what's done and what fails.

**What's still open or risky**
- **One local test run:** the agent still can't know a newly written browser test is sound. I'd allow one targeted run per run, capped at 3 minutes, and rely on the failure comment for the rest.
- **Depends on the action:** it relies on the action using a plain `git push`. For issue-based runs it pushes an explicit branch, which ignores this setting. Only PR runs matter here.
- **Latency:** landing takes 5 to 8 minutes longer, and the PR shows nothing until the gate passes.
- **PR moved meanwhile:** if you push to the PR branch, the WIP has to merge. A conflict means parking it with a comment.
- **A strict gate parks everything:** the flaky edge-arrows test would block landing, so the gate should only check the changed tests.

I'd build it in this order:
1. The push redirect, tested with one throwaway `oc` comment.
2. The ready/wip gate and landing job.
3. The handoff note.

Should I start with step 1?


> on 2nd thought, having too many commits on pr is acceptable if the heavy tests only run when a whole feature is decided to be completed, thoughts



