#!/usr/bin/env bash
# Push this project's history to GitHub.
#
# The build sandbox that produced these commits has no GitHub login, so the
# final push has to come from a machine that does: your own. Run this from
# the unzipped project folder.
#
#   ./scripts/push-to-github.sh
#
# It is a fast-forward on top of the repo's existing "Initial commit" — nothing
# on GitHub is overwritten or force-pushed.
set -euo pipefail

REPO_URL="https://github.com/UncleEbi/Hotel-Diesel-Corporate-Credit-Shield"
BRANCH="main"
BUNDLE="artifacts/leakage-shield.bundle"

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

# If the download arrived without .git, rebuild the repository from the bundle
# that ships alongside it. The history (including the original Initial commit)
# is complete, so the result is identical either way.
if [ ! -d .git ]; then
  if [ ! -f "$BUNDLE" ]; then
    echo "No .git and no $BUNDLE — cannot rebuild history. Re-download the source." >&2
    exit 1
  fi
  say "No .git present: restoring history from $BUNDLE"
  git clone -q --branch "$BRANCH" "$BUNDLE" .repo-restore
  shopt -s dotglob
  mv .repo-restore/.git .git
  rm -rf .repo-restore
fi

git remote remove origin 2>/dev/null || true
git remote add origin "$REPO_URL"
say "Fetching $REPO_URL"
git fetch origin --quiet

if ! git rev-parse --verify --quiet "origin/$BRANCH" >/dev/null; then
  echo "origin/$BRANCH does not exist yet: this push will create it."
elif git merge-base --is-ancestor "origin/$BRANCH" "$BRANCH"; then
  echo "Fast-forward: $(git rev-list --count "origin/$BRANCH..$BRANCH") commit(s) to push."
else
  echo "Warning: local $BRANCH is not a descendant of origin/$BRANCH." >&2
  echo "Inspect with: git log --oneline --graph origin/$BRANCH..$BRANCH" >&2
  exit 1
fi

say "Pushing. If asked, sign in with your GitHub account, or use a personal"
echo "access token as the password (a token with 'repo' scope works)."
git push origin "$BRANCH"

say "Done."
git --no-pager log --oneline -3
echo
echo "Open: https://github.com/UncleEbi/Hotel-Diesel-Corporate-Credit-Shield"
