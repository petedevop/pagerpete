#!/usr/bin/env bash
# Shared helpers for .githooks (sourced, not executed directly).
set -euo pipefail

GITHOOK_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GITHOOK_BANNED_SKIP_NOTICED=0

githook_staged_paths() {
	git diff --cached --name-only --diff-filter=ACMRT
}

githook_fail() {
	echo "pre-commit: $1" >&2
	exit 1
}

githook_notice_banned_skip_once() {
	if [[ "$GITHOOK_BANNED_SKIP_NOTICED" -eq 0 ]]; then
		GITHOOK_BANNED_SKIP_NOTICED=1
		node -e "import('./scripts/lib/banned-hashes.mjs').then((m) => m.noticeBannedSkipped('pre-commit banned-hash'))" >&2
	fi
}

githook_precommit_blocked_path() {
	local path="$1"
	case "$path" in
		.pagerpete/* | .pagerpete) return 0 ;;
		.dev.vars.example) return 1 ;;
		.dev.vars | .dev.vars.*) return 0 ;;
		.env | .env.*) return 0 ;;
		docs/ai/private | docs/ai/private/*) return 0 ;;
	esac
	case "$path" in
		*.pem) return 0 ;;
	esac
	return 1
}

githook_precommit_scan_public_html() {
	local path="$1"
	[[ "$path" == public/* ]] || return 0
	[[ "$path" == *.html ]] || return 0
	local tmp
	tmp="$(git show ":$path")" || return 0
	if printf '%s' "$tmp" | grep -q 'style="'; then
		githook_fail "refusing inline style= in $path (use CSS files; CSP/style-src 'self')"
	fi
	# Portable (BSD + GNU): ERE has no lookahead, so parse script tags in node.
	if ! printf '%s' "$tmp" | node -e '
		let html = "";
		process.stdin.on("data", (c) => (html += c));
		process.stdin.on("end", () => {
			const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
			for (const m of html.matchAll(re)) {
				const attrs = m[1];
				if (/\bsrc\s*=/i.test(attrs)) continue;
				if (/\btype\s*=\s*["\x27]?application\/ld\+json/i.test(attrs)) continue;
				if (m[2].trim()) process.exit(1);
			}
		});
	'; then
		githook_fail "refusing inline <script> without src in $path"
	fi
}

githook_precommit_scan_public_text_banned() {
	local path="$1"
	[[ "$path" == public/* ]] || return 0
	case "$path" in
		*.html | *.css | *.js | *.json | *.txt | *.svg | *.xml | *.webmanifest) ;;
		*) return 0 ;;
	esac
	local tmp scan_out rc
	tmp="$(git show ":$path" 2>/dev/null)" || return 0
	rc=0
	scan_out="$(printf '%s' "$tmp" | node "$GITHOOK_ROOT/scripts/githook-banned-hash-scan.mjs" 2>&1)" || rc=$?
	if [[ "$scan_out" == *GITHOOK_BANNED_SKIP* ]]; then
		githook_notice_banned_skip_once
		return 0
	fi
	if [[ "$rc" -eq 0 ]]; then
		githook_fail "refusing banned hash match in staged $path"
	fi
}

githook_precommit_size_limit() {
	local path="$1"
	local max_bytes=1048576
	local size
	size="$(git cat-file -s ":$path" 2>/dev/null || echo 0)"
	if [[ "$size" -gt "$max_bytes" ]]; then
		githook_fail "refusing $path (${size} B > 1 MiB staged limit)"
	fi
}