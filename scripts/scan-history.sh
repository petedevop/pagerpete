#!/usr/bin/env bash
# Scan reachable git history for secrets and PII (read-only).
set -euo pipefail

if (( BASH_VERSINFO[0] < 4 )); then
	for alt in /opt/homebrew/bin/bash /usr/local/bin/bash bash; do
		if [[ -x "$alt" ]] && "$alt" -c '(( BASH_VERSINFO[0] >= 4 ))' 2>/dev/null; then
			exec "$alt" "$0" "$@"
		fi
	done
	echo "scan-history: requires bash 4+ (macOS /bin/bash 3.2 is too old; install Homebrew bash)" >&2
	exit 1
fi

ROOT="${REPO_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
cd "$ROOT"

if ! git rev-parse --git-dir >/dev/null 2>&1; then
	echo "scan-history: not a git repository" >&2
	exit 1
fi

export REPO_ROOT="$ROOT"

TMP="$(mktemp)"
HITS="$(mktemp)"
trap 'rm -f "$TMP" "$HITS"' EXIT

# Reachable branch/remotes only (no stash/other refs from --all).
git log -p --no-color --branches --remotes >"$TMP" || {
	echo "scan-history: git log failed" >&2
	exit 1
}

export PATCH_FILE="$TMP"
set +e
node "$ROOT/scripts/scan-history-scan.mjs" >"$HITS"
scan_ec=$?
set -e

if [[ "$scan_ec" -eq 1 ]]; then
	echo "scan-history: scanner failed (exit $scan_ec)" >&2
	exit 1
fi

FAIL=0
while IFS=$'\t' read -r cat commit file; do
	[[ -z "$cat" ]] && continue
	echo "FAIL: category=$cat commit=$commit file=$file" >&2
	FAIL=1
done <"$HITS"

if [[ "$scan_ec" -eq 2 || "$FAIL" -ne 0 ]]; then
	echo "scan-history: failed — review FAIL lines above" >&2
	exit 1
fi

echo "scan-history: ok (no matches)"
exit 0
