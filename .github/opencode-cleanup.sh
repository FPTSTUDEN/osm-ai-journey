#!/usr/bin/env bash
# Runs after a successful opencode step. The agent's commit is made and pushed by the opencode action, so a rule like
# "don't commit lock files or test-results" can only be enforced here: take those files out of the branch with a
# follow-up commit and say so on the PR. Run by .github/workflows/opencode.yml.
# Inputs (env): GH_TOKEN (also used to push), REPO, NUMBER, DEFAULT_BRANCH.
set -uo pipefail

MARKER='<!-- opencode-cleanup -->'

# ── helpers ────────────────────────────────────────────────────────────────────

post_comment() {
  local body="$1"
  local note="$RUNNER_TEMP/opencode-cleanup.md"
  printf '%s\n' "$MARKER" "$body" > "$note"
  if [ -z "${NUMBER:-}" ] || [ -z "${REPO:-}" ]; then cat "$note"; return; fi
  local existing
  existing=$(gh api "repos/$REPO/issues/$NUMBER/comments" --paginate \
    --jq ".[] | select(.body | startswith(\"$MARKER\")) | .id" 2>/dev/null | tail -1)
  if [ -n "$existing" ]; then
    gh api -X PATCH "repos/$REPO/issues/comments/$existing" -F "body=@$note" --silent \
      || echo "::warning::Couldn't update cleanup comment #$existing"
  else
    gh api "repos/$REPO/issues/$NUMBER/comments" -F "body=@$note" --silent \
      || echo "::warning::Couldn't comment on #$NUMBER"
  fi
}

fence() {
  printf '~~~~text\n'
  head -n 20 <<< "$1" | sed 's/~~~~/~ ~ ~ ~/g'
  local count
  count=$(wc -l <<< "$1")
  if [ "$count" -gt 20 ]; then echo "… and $((count - 20)) more"; fi
  printf '~~~~\n'
}

# ── guards ─────────────────────────────────────────────────────────────────────

# Fetch so HEAD matches the remote after the agent's own push.
branch=$(git branch --show-current)
if [ -z "$branch" ]; then
  # Detached HEAD: the opencode action checked out a ref without a branch name.
  # Try to resolve from GITHUB_REF or the PR.
  branch="${GITHUB_HEAD_REF:-}"
  if [ -z "$branch" ] && [ -n "${NUMBER:-}" ]; then
    branch=$(gh pr view "$NUMBER" --repo "$REPO" --json headRefName -q .headRefName 2>/dev/null || true)
  fi
fi
if [ -z "$branch" ] || [ "$branch" = "${DEFAULT_BRANCH:-main}" ]; then
  echo "On '${branch:-a detached HEAD}': nothing to clean."
  exit 0
fi

git fetch -q --no-tags origin "$branch" 2>/dev/null || true
# Soft-reset to the remote tip so our follow-up commit stacks cleanly on top of whatever the agent pushed.
remote_tip=$(git rev-parse "origin/$branch" 2>/dev/null || true)
if [ -n "$remote_tip" ]; then
  git reset -q --soft "$remote_tip"
fi

# ── find stray files ───────────────────────────────────────────────────────────

# Patterns we never want committed in this repo.
BAD_PATTERNS=(package-lock.json yarn.lock)
BAD_PREFIXES=(test-results/ playwright-report/)

# Tracked files matching the patterns (committed by the agent).
mapfile -d '' tracked < <(
  git ls-files -z -- "${BAD_PATTERNS[@]}" \
    $(printf -- '--' && printf ' %s*' "${BAD_PREFIXES[@]}") 2>/dev/null || true
)

# Untracked files matching the patterns (generated but not yet committed; stage them so we can remove them cleanly).
mapfile -d '' untracked < <(
  git ls-files -z --others --exclude-standard -- "${BAD_PATTERNS[@]}" \
    $(printf -- '--' && printf ' %s*' "${BAD_PREFIXES[@]}") 2>/dev/null || true
)

all=("${tracked[@]}" "${untracked[@]}")
if [ "${#all[@]}" -eq 0 ]; then
  echo "No stray files found."
  exit 0
fi

# ── remove and push ───────────────────────────────────────────────────────────

# Stage untracked strays first (so git rm --cached can handle everything uniformly).
if [ "${#untracked[@]}" -gt 0 ]; then
  git add -f -- "${untracked[@]}" 2>/dev/null || true
fi

list=$(printf '%s\n' "${all[@]}")
count=${#all[@]}

git rm -q --cached -- "${all[@]}" 2>/dev/null || true

# The opencode action installs its own credential header while it runs and restores whatever was there before,
# which can leave none. Give this push its own, same as the action does.
auth="AUTHORIZATION: basic $(printf 'x-access-token:%s' "${GH_TOKEN:-}" | base64 -w0)"

if git diff --cached --quiet; then
  echo "Nothing staged after removal (files may already be absent from the index)."
  exit 0
fi

if git commit -q \
     -m "Remove files that shouldn't be committed" \
     -m "$(printf '%s\n' "${all[@]}") came in with the opencode agent's changes (CI rules: .github/opencode-ci.md)." \
     --author="FPTSTUDEN <126749897+FPTSTUDEN@users.noreply.github.com>" \
     --trailer="Co-authored-by: opencode-agent[bot] <opencode-agent[bot]@users.noreply.github.com>" \
   && git -c "http.https://github.com/.extraheader=$auth" push -q origin "HEAD:$branch"; then
  result="Removed from \`$branch\` in a follow-up commit."
  body="### opencode clean-up

Removed $count file(s) that the agent committed but this repo doesn't track:

$(fence "$list")"
else
  result="Couldn't push the clean-up (the branch may have moved). Remove these from \`$branch\` yourself:"
  echo "::warning title=opencode clean-up not pushed::$count file(s) that shouldn't be committed are still on $branch"
  body="### opencode clean-up

Couldn't push the clean-up (the branch may have moved). Remove these from \`$branch\` yourself with \`git rm --cached\`:

$(fence "$list")"
fi

echo "$result"
post_comment "$body"
