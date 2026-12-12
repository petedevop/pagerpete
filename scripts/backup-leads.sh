#!/usr/bin/env bash
# Weekly export of the live D1 leads table to ~/Backups/pagerpete-leads (owner Mac only).
# launchd runs the copy that `make install-leads-backup` puts on the internal disk
# (~/.local/share/pagerpete-leads-backup): macOS privacy controls block launchd jobs
# from reading external volumes such as /Volumes/Ext, so the job must not touch the repo.
set -euo pipefail
export PATH=/opt/homebrew/bin:$HOME/.local/bin:$PATH

HERE="$(cd "$(dirname "$0")" && pwd)"
# Installed copy: wrangler.jsonc sits next to this script. Repo copy: it is one level up.
if [ -f "$HERE/wrangler.jsonc" ]; then DEFAULT_CONFIG="$HERE/wrangler.jsonc"; else DEFAULT_CONFIG="$HERE/../wrangler.jsonc"; fi
CONFIG="${PP_WRANGLER_CONFIG:-$DEFAULT_CONFIG}"
OUT="${PP_BACKUP_DIR:-$HOME/Backups/pagerpete-leads}"
LOG="${PP_BACKUP_LOG:-$HOME/Library/Logs/pagerpete-leads-backup.log}"
KEEP="${PP_BACKUP_KEEP:-26}"   # ~6 months of weekly files
ENV_FILE="$HOME/.config/pagerpete/backup.env"
[ -f "$ENV_FILE" ] && . "$ENV_FILE"   # may set PP_BACKUP_PING_URL

fail() { echo "$(date -u +%FT%TZ) FAIL: $*" >>"$LOG"; [ -n "${PP_BACKUP_PING_URL:-}" ] && curl -fsS -m 10 "$PP_BACKUP_PING_URL/fail" >/dev/null 2>&1 || true; exit 1; }

[ -f "$CONFIG" ] || fail "wrangler config not found: $CONFIG (run make install-leads-backup)"

mkdir -p "$OUT" && chmod 700 "$OUT"
f="$OUT/leads-$(date -u +%Y%m%dT%H%M%SZ).sql"
( cd "$(dirname "$CONFIG")" && npx --no-install wrangler d1 export pagerpete --remote --config "$CONFIG" --table leads --output "$f" ) >>"$LOG" 2>&1 || fail "wrangler export failed"
[ -s "$f" ] && grep -q "CREATE TABLE" "$f" || fail "export empty or invalid"
gzip -9 "$f" && chmod 600 "$f.gz"

# Keep the newest $KEEP files.
ls -1t "$OUT"/leads-*.sql.gz 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do rm -f "$old"; done

echo "$(date -u +%FT%TZ) OK: $f.gz" >>"$LOG"
[ -n "${PP_BACKUP_PING_URL:-}" ] && curl -fsS -m 10 "$PP_BACKUP_PING_URL" >/dev/null 2>&1 || true
