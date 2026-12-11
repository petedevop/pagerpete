#!/usr/bin/env bash
# Smoke tests for cursor-shell-guard and githook path rules (no network).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# The public mirror ships without .cursor/ (export-ignore), so there is nothing to test.
if [ ! -f .cursor/hooks/git-commit-guard.sh ]; then
	echo "test-hook-guards: .cursor hooks not present, skipping"
	exit 0
fi

failures=0

assert_deny() {
	local label="$1"
	local cmd="$2"
	local out
	out="$(jq -n --arg c "$cmd" '{command:$c}' | bash scripts/cursor-shell-guard.sh)"
	if [[ "$(jq -r '.permission' <<<"$out")" != "deny" ]]; then
		echo "FAIL: expected deny for $label" >&2
		echo "  command: $cmd" >&2
		echo "  got: $out" >&2
		failures=$((failures + 1))
	fi
}

assert_allow() {
	local label="$1"
	local cmd="$2"
	local out
	out="$(jq -n --arg c "$cmd" '{command:$c}' | bash scripts/cursor-shell-guard.sh)"
	if [[ "$(jq -r '.permission' <<<"$out")" != "allow" ]]; then
		echo "FAIL: expected allow for $label" >&2
		echo "  command: $cmd" >&2
		echo "  got: $out" >&2
		failures=$((failures + 1))
	fi
}

assert_deny "force push" "git push origin cursor/foo -f"
assert_deny "force-with-lease" "git push --force-with-lease origin main"
assert_deny "filter-branch" "git filter-branch --all"
assert_deny "rebase" "git rebase origin/main"
assert_deny "dev.vars commit" "git add .dev.vars && git commit -m x"
assert_allow "dev.vars.example commit" "git add .dev.vars.example && git commit -m x"
assert_deny "retired deploy config" "npx wrangler deploy --config wrangler.deploy.jsonc"
assert_deny "wrangler dns" "npx wrangler dns record create"

assert_allow "dry-run deploy" "npx wrangler deploy --dry-run --outdir .wrangler/dry"
assert_allow "deploy" "npx wrangler deploy"
assert_allow "preview upload" "npx wrangler versions upload --message x"
assert_allow "git status" "git status"

gc_deny() {
	local label="$1"
	local cmd="$2"
	local out
	out="$(jq -n --arg c "$cmd" '{command:$c}' | bash .cursor/hooks/git-commit-guard.sh)"
	if [[ "$(jq -r '.permission' <<<"$out")" != "deny" ]]; then
		echo "FAIL: git-commit-guard expected deny for $label" >&2
		echo "  command: $cmd" >&2
		echo "  got: $out" >&2
		failures=$((failures + 1))
	fi
}

gc_allow_non_commit() {
	local label="$1"
	local cmd="$2"
	local out
	out="$(jq -n --arg c "$cmd" '{command:$c}' | bash .cursor/hooks/git-commit-guard.sh)"
	if [[ "$(jq -r '.permission' <<<"$out")" != "allow" ]]; then
		echo "FAIL: git-commit-guard expected allow for $label" >&2
		echo "  got: $out" >&2
		failures=$((failures + 1))
	fi
}

gc_deny "no-verify" "git commit --no-verify -m x"
gc_allow_non_commit "non-commit" "git status"

# githook path helper
# shellcheck source=scripts/githook-lib.sh
source "$ROOT/scripts/githook-lib.sh"
if ! githook_precommit_blocked_path ".pagerpete/secret"; then
	echo "FAIL: .pagerpete should be blocked" >&2
	failures=$((failures + 1))
fi
if githook_precommit_blocked_path "README.md"; then
	echo "FAIL: README should be allowed" >&2
	failures=$((failures + 1))
fi

# pre-commit inline <script> scan (must work with BSD grep on macOS too)
scan_tmp="$(mktemp -d)"
trap 'rm -rf "$scan_tmp"' EXIT
git -C "$scan_tmp" init -q
mkdir -p "$scan_tmp/public"
scan_case() {
	local label="$1" want="$2" html="$3" rc=0
	printf '%s' "$html" >"$scan_tmp/public/t.html"
	git -C "$scan_tmp" add public/t.html
	(cd "$scan_tmp" && githook_precommit_scan_public_html public/t.html) 2>/dev/null || rc=$?
	if [[ "$want" == "block" && "$rc" -eq 0 ]] || [[ "$want" == "allow" && "$rc" -ne 0 ]]; then
		echo "FAIL: inline-script scan $label (want $want, rc=$rc)" >&2
		failures=$((failures + 1))
	fi
}
scan_case "inline script" block '<p>x</p><script>alert(1)</script>'
scan_case "inline module" block '<SCRIPT type="module">import "x"</SCRIPT>'
scan_case "external script" allow '<script type="module" src="/js/main.js"></script>'
scan_case "json-ld" allow '<script type="application/ld+json">{"@type":"Person"}</script>'
scan_case "empty script" allow '<script></script>'
scan_case "public/index.html" allow "$(cat "$ROOT/public/index.html")"

if [[ "$failures" -gt 0 ]]; then
	echo "hook-guards: $failures failure(s)" >&2
	exit 1
fi

echo "hook-guards: ok"
