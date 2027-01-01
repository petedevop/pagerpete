#!/usr/bin/env bash
# Fetch, cut and commit this week's AI Data Centre Weekly. It never pushes: Pete
# reads the issue and pushes it himself. `make install-weekly` runs it on Mondays.
# On failure it logs, notifies and leaves the tree as it is. See docs/runbook.md.
set -Eeuo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
LOG="${PP_WEEKLY_LOG:-$HOME/Library/Logs/pagerpete-weekly.log}"
export PATH="/opt/homebrew/bin:$HOME/.local/bin:$PATH"
# launchd starts with a bare PATH; Node comes from nvm.
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  set +eu
  . "$HOME/.nvm/nvm.sh" --no-use && nvm use "$(cat "$REPO/.nvmrc" 2>/dev/null || echo default)" >/dev/null
  set -eu
fi

mkdir -p "$(dirname "$LOG")"
exec >>"$LOG" 2>&1

say() { echo "$(date -u +%FT%TZ) $*"; }
notify() {
  [ -n "${PP_WEEKLY_QUIET:-}" ] && return 0
  osascript -e "display notification \"$1\" with title \"AI Data Centre Weekly\"" >/dev/null 2>&1 || true
}
die() {
  trap - ERR
  say "FAIL: $*"
  notify "Stopped. See Library/Logs/pagerpete-weekly.log"
  exit 1
}
trap 'die "line $LINENO: $BASH_COMMAND"' ERR

cd "$REPO"
say "start"

LOCK="$(git rev-parse --git-dir)/weekly.lock"
mkdir "$LOCK" 2>/dev/null || die "already running (remove $LOCK if not)"
trap 'rmdir "$LOCK"' EXIT

[ "$(git branch --show-current)" = "main" ] || die "not on main"
[ -z "$(git status --porcelain)" ] || die "tree is not clean"
git pull --rebase

make capex-fetch
make -C capex build

# A new evidence match needs a person's verdict before anything is published.
node -e '
const { campuses } = require("./capex/site-data/pipeline.json");
const open = Object.entries(campuses).filter(([, v]) => v.agree?.verdict === "unreviewed");
for (const [id] of open) console.log(`unreviewed evidence match: ${id}`);
process.exit(open.length ? 1 : 0);
' || die "review the matches above in capex/curated/evidence_review.yaml"

ID="$(date -u +%F)"
(cd capex && .venv/bin/python -m capex weekly --id "$ID")
make capex-import
node scripts/generate-capex-og.mjs
node scripts/prerender-weekly.mjs
node scripts/generate-weekly-assets.mjs "$ID"
node scripts/stamp-assets.mjs
make check

git add -- content/weekly content/capex capex/site-data public/weekly \
  public/case-studies/ai-datacentres public/index.html public/data/index.html public/sitemap.xml
if git status --porcelain | grep -q '^.[^ ]'; then
  git status --short
  die "files changed outside the weekly paths"
fi
NUMBER="$(node -p "require('./content/weekly/issues/$ID.json').number")"
git commit -m "Weekly report: issue $NUMBER, $ID"
# CI scans every commit for private details, so find out now and not after the push.
bash scripts/scan-history.sh || die "issue $NUMBER is committed but fails the history scan; don't push it"

say "OK: issue $NUMBER is committed, not pushed"
notify "Issue $NUMBER is ready to read"
