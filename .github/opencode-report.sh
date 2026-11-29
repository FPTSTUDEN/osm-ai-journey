#!/usr/bin/env bash
# Posts a comment on the issue or PR after an opencode run fails, is cancelled or times out: which step failed, the
# error messages, and the agent's unpushed work if any was saved. Run by .github/workflows/opencode.yml.
# Inputs (env): GH_TOKEN, REPO, RUN_ID, RUN_ATTEMPT, NUMBER, RUN_URL, JOB_STATUS, PATCH, FILES, ARTIFACT_URL.
set -uo pipefail

body="$RUNNER_TEMP/opencode-report.md"
jobs=$(gh api "repos/$REPO/actions/runs/$RUN_ID/attempts/$RUN_ATTEMPT/jobs" 2>/dev/null || echo '{}')
job_id=$(jq -r '[.jobs[]? | select(.name == "opencode")][0].id // empty' <<<"$jobs")
failed_steps=$(jq -r '[.jobs[]? | select(.name == "opencode")][0].steps[]? | select(.conclusion == "failure" or .conclusion == "cancelled") | "- \(.name) (\(.conclusion))"' <<<"$jobs")

errors=""
if [ -n "$job_id" ]; then
  # Error annotations: what `core.setFailed` and failed shell steps report ("Author identity unknown", "exit code 1").
  errors=$(gh api "repos/$REPO/check-runs/$job_id/annotations" --jq '.[] | select(.annotation_level == "failure") | .message' 2>/dev/null | head -c 3000 || true)
fi

case "$JOB_STATUS" in
  cancelled) title="opencode run was cancelled or timed out" ;;
  *) title="opencode run failed" ;;
esac

{
  echo "<!-- opencode-run-report -->"
  echo "### $title"
  echo
  echo "[Run $RUN_ID]($RUN_URL)"
  echo
  if [ -n "$failed_steps" ]; then
    echo "**Failed step**"
    echo "$failed_steps"
    echo
  fi
  if [ -n "$errors" ]; then
    echo "**Error**"
    echo '~~~~text'
    # Messages are untrusted text: keep them inside the fence.
    sed 's/~~~~/~ ~ ~ ~/g' <<<"$errors"
    echo '~~~~'
    echo
  fi
  if [ -s "$PATCH" ]; then
    count=$(wc -l < "$FILES" | tr -d ' ')
    echo "**Unpushed work saved** ($count changed files, kept 7 days)"
    echo
    if [ -n "${ARTIFACT_URL:-}" ]; then echo "[Download opencode-work]($ARTIFACT_URL)"; echo; fi
    echo '~~~~text'
    head -n 30 "$FILES" | sed 's/~~~~/~ ~ ~ ~/g'
    if [ "$count" -gt 30 ]; then echo "… and $((count - 30)) more"; fi
    echo '~~~~'
    echo
    echo "To apply it on the PR branch:"
    echo '```bash'
    echo "gh run download $RUN_ID -n opencode-work && git apply opencode-work.patch"
    echo '```'
  else
    echo "**Unpushed work:** none (nothing was changed, or it was already pushed)."
  fi
} > "$body"

gh api "repos/$REPO/issues/$NUMBER/comments" -F "body=@$body" --silent && echo "Posted the run report on #$NUMBER"
