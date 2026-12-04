#!/usr/bin/env bash
# Cursor beforeShellExecution guard — reads hook JSON on stdin, prints permission JSON on stdout.
set -euo pipefail

if ! command -v jq >/dev/null 2>&1; then
	echo '{"permission":"deny","user_message":"cursor-shell-guard requires jq","agent_message":"Install jq or use node-based guard."}' >&2
	exit 0
fi

payload="$(cat)"
command="$(jq -r '.command // empty' <<<"$payload")"

allow() {
	echo '{"permission":"allow"}'
	exit 0
}

deny() {
	local msg="$1"
	jq -n --arg m "$msg" '{permission:"deny", user_message:$m, agent_message:$m}'
	exit 0
}

[[ -n "$command" ]] || allow

# --- git force push (never) ---
if printf '%s' "$command" | grep -Eq 'git[[:space:]]+push'; then
	if printf '%s' "$command" | grep -Eq '(--force-with-lease|--force|-f[[:space:]]| -f$|[[:space:]]-f[[:space:]])'; then
		deny "Blocked: git force-push is not allowed in this repo."
	fi
fi

# --- git reset --hard on shared integration branches ---
SHARED_BRANCH_RE='^(main|master)$'
if printf '%s' "$command" | grep -Eq 'git[[:space:]]+reset[[:space:]]+(--hard|hard)'; then
	cur="$(git branch --show-current 2>/dev/null || true)"
	if [[ "$cur" =~ $SHARED_BRANCH_RE ]]; then
		deny "Blocked: git reset --hard on shared branch '$cur'."
	fi
fi

# --- history rewrite ---
if printf '%s' "$command" | grep -Eq 'git[[:space:]]+(filter-branch|filter-repo)'; then
	deny "Blocked: git history rewrite commands are not allowed."
fi
if printf '%s' "$command" | grep -Eq 'git[[:space:]]+rebase'; then
	deny "Blocked: git rebase (history rewrite). Merge or push to main instead."
fi

# --- secrets / local-only paths in add/commit ---
if printf '%s' "$command" | grep -Eq 'git[[:space:]]+(add|commit)'; then
	if printf '%s' "$command" | grep -Eq '\.pagerpete/|\.env(\.|$)|\.pem\b|docs/ai/private'; then
		deny "Blocked: git add/commit must not include .pagerpete/, .dev.vars, .env*, *.pem, or docs/ai/private."
	fi
	scrubbed="$(printf '%s' "$command" | sed 's/\.dev\.vars\.example//g')"
	if printf '%s' "$scrubbed" | grep -Fq '.dev.vars'; then
		deny "Blocked: git add/commit must not include .pagerpete/, .dev.vars, .env*, *.pem, or docs/ai/private."
	fi
fi

# --- wrangler mutating ops ---
if printf '%s' "$command" | grep -Eiq 'wrangler|npx[[:space:]]+wrangler'; then
	if printf '%s' "$command" | grep -Eiq 'dns'; then
		deny "Blocked: wrangler DNS changes require Pete's explicit OK (see docs/deploy.md)."
	fi
	if printf '%s' "$command" | grep -Eiq 'email[[:space:]-]?routing|wrangler[[:space:]]+email'; then
		deny "Blocked: Cloudflare Email Routing changes are not allowed from agent shells."
	fi
	# The old deploy-config path is retired; wrangler.jsonc is the real config now.
	if printf '%s' "$command" | grep -q 'wrangler\.deploy\.jsonc'; then
		deny "Blocked: wrangler.deploy.jsonc is retired — wrangler.jsonc holds the real config (see docs/deploy.md)."
	fi
fi

allow
