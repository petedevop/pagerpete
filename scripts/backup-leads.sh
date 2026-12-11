#!/usr/bin/env bash
# Weekly export of the live D1 leads table to ~/Backups/pagerpete-leads (owner Mac only).
set -euo pipefail
export PATH=/opt/homebrew/bin:$HOME/.local/bin:$PATH

REPO="${PP_REPO:-/Volumes/Ext/pagerpete.com}"
OUT="${PP_BACKUP_DIR:-$HOME/Backups/pagerpete-leads}"
LOG="${PP_BACKUP_LOG:-$HOME/Library/Logs/pagerpete-leads-backup.log}"
KEEP="${PP_BACKUP_KEEP:-26}"   # ~6 months of weekly files
ENV_FILE="$HOME/.config/pagerpete/backup.env"
[ -f "$ENV_FILE" ] && . "$ENV_FILE"   # may set PP_BACKUP_PING_URL

fail() { echo "$(date -u +%FT%TZ) FAIL: $*" >>"$LOG"; [ -n "${PP_BACKUP_PING_URL:-}" ] && curl -fsS -m 10 "$PP_BACKUP_PING_URL/fail" >/dev/null 2>&1 || true; exit 1; }

CONFIG="$REPO/wrangler.jsonc"
[ -f "$CONFIG" ] || fail "wrangler.jsonc not found (is /Volumes/Ext mounted?)"

mkdir -p "$OUT" && chmod 700 "$OUT"
f="$OUT/leads-$(date -u +%Y%m%dT%H%M%SZ).sql"
( cd "$(dirname "$CONFIG")" && npx wrangler d1 export pagerpete --remote --config "$CONFIG" --table leads --output "$f" ) >>"$LOG" 2>&1 || fail "wrangler export failed"
[ -s "$f" ] && grep -q "CREATE TABLE" "$f" || fail "export empty or invalid"
gzip -9 "$f" && chmod 600 "$f.gz"

# Keep the newest $KEEP files.
ls -1t "$OUT"/leads-*.sql.gz 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do rm -f "$old"; done

echo "$(date -u +%FT%TZ) OK: $f.gz" >>"$LOG"
[ -n "${PP_BACKUP_PING_URL:-}" ] && curl -fsS -m 10 "$PP_BACKUP_PING_URL" >/dev/null 2>&1 || true
