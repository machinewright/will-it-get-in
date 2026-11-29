#!/usr/bin/env bash
# Publish the merged site to GitHub Pages (machinewright/will-it-get-in). Every test suite must pass first.
set -euo pipefail
cd "$(dirname "$0")/.."
OWNER=machinewright; REPO=will-it-get-in
[ -z "$(git status --porcelain)" ] || { echo "uncommitted changes; commit first" >&2; exit 1; }
[ "$(git branch --show-current)" = master ] || { echo "not on master" >&2; exit 1; }
source ~/.nvm/nvm.sh >/dev/null 2>&1 || true
node --test test/*.test.js >/dev/null || { echo "tests fail" >&2; exit 1; }
for t in test test-caravan test-mobility; do node drive/$t.js >/dev/null || { echo "drive/$t.js fails" >&2; exit 1; }; done
git push "https://github.com/$OWNER/$REPO.git" HEAD:main
echo "https://$OWNER.github.io/$REPO/"
