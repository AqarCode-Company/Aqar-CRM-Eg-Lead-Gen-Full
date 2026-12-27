#!/usr/bin/env bash
# Lists, and with MODE=delete removes, branches whose pull request was merged into the default
# branch. Called by .github/workflows/branch-cleanup.yml, which documents the rules.
#
# Needs GH_REPO, GH_TOKEN and DEFAULT_BRANCH. ALSO_DELETE names reviewed branches that have no merged
# pull request; the protections below still apply to them.
set -euo pipefail

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

gh api --paginate "repos/$GH_REPO/branches?per_page=100" \
  --jq '.[] | [.name, .commit.sha, (.protected | tostring)] | @tsv' > "$work/branches"
# A pull request from a fork can carry the name of a branch here, so only same-repository heads count.
gh api --paginate "repos/$GH_REPO/pulls?state=all&per_page=100" \
  --jq '.[] | [.state, (.merged_at != null | tostring), .base.ref, .head.ref, .head.sha, (.head.repo.full_name // "-")] | @tsv' > "$work/pulls"
printf '%s\n' ${ALSO_DELETE:-} > "$work/also"

awk -F'\t' -v main="$DEFAULT_BRANCH" -v repo="$GH_REPO" -v also="$work/also" '
  BEGIN { while ((getline name < also) > 0) if (name != "") reviewed[name] = 1 }
  FILENAME ~ /pulls$/ {
    if ($1 == "open") { busy[$3] = 1; if (tolower($6) == tolower(repo)) busy[$4] = 1 }
    if ($2 == "true" && $3 == main && tolower($6) == tolower(repo)) merged[$4 "\t" $5] = 1
    next
  }
  $1 == main || $3 == "true" || ($1 in busy) { next }
  ($1 "\t" $2) in merged || ($1 in reviewed) { print $1 "\t" $2 }
' "$work/pulls" "$work/branches" > "$work/delete"

total=$(wc -l < "$work/branches")
count=$(wc -l < "$work/delete")
{
  echo "$count of $total branches can be deleted:"
  echo
  cut -f1 "$work/delete" | sed 's/.*/- `&`/'
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"

if [[ "${MODE:-list}" != delete ]]; then
  echo "Nothing was deleted. Run again with the mode set to delete."
  exit 0
fi

failed=0
while IFS=$'\t' read -r name sha; do
  # The lease makes GitHub refuse the deletion if someone pushed after the list was read.
  git push --quiet --force-with-lease="refs/heads/$name:$sha" origin ":refs/heads/$name" || {
    echo "::warning::Kept $name: GitHub refused the deletion."
    failed=$((failed + 1))
  }
done < "$work/delete"
echo "Deleted $((count - failed)) branches, kept $failed that GitHub refused."
