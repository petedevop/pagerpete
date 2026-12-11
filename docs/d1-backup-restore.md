# D1 backup and restore — pagerpete.com

Read-only guidance for operators. Production mutations require owner approval.

## Time Travel (production)

D1 **Time Travel** is always on for databases on the **production** storage backend (`wrangler d1 info pagerpete` → `version: production`). No manual backup job is required for point-in-time recovery within the retention window.

| Plan | How far back |
|------|----------------|
| Workers **Free** | **7 days** (minute granularity via bookmarks) |
| Workers **Paid** | **30 days** |

Bookmarks older than the plan limit cannot be used. Restoring **overwrites** the live database in place; in-flight queries are cancelled. Each restore returns a bookmark you can use to undo.

### Before a risky migration (e.g. `0003_incidents_ref_unique.sql`)

1. **Read-only duplicate check** on production:

```sql
SELECT ref, COUNT(*) AS c FROM incidents GROUP BY ref HAVING c > 1;
```

Empty result required before applying `0003`.

2. Note a restore bookmark (read-only):

```sh
npx wrangler d1 time-travel info pagerpete --remote
```

3. Apply migration only after check passes (see [deploy.md](deploy.md)).

### Restore (destructive)

```sh
# By RFC3339 timestamp (UTC)
npx wrangler d1 time-travel restore pagerpete --remote \
  --timestamp="2026-11-03T12:00:00Z"

# Or by bookmark from `time-travel info`
npx wrangler d1 time-travel restore pagerpete --remote \
  --bookmark=BOOKMARK_FROM_INFO
```

Confirm the prompt. Save the **previous bookmark** from the command output if you may need to undo.

Official reference: [Cloudflare D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) (limits verified 2026-11-03).

## Local export (dev only)

`make d1-export` dumps the **local** Miniflare D1 (after `make migrate-local` / `make seed`) to `.d1-export/` (gitignored). It does **not** touch production. Use it for fixtures and reviews, not as a production backup.

## Weekly off-Cloudflare backup (leads)

A launchd job on the Mac runs `scripts/backup-leads.sh` every Monday at 09:00 local time. It exports the live `leads` table with `wrangler d1 export --remote` (using the repo's `wrangler.jsonc`), gzip-compresses the SQL under `~/Backups/pagerpete-leads/` (mode 700 on the folder, 600 on files), keeps ~26 weeks, and optionally pings a HetrixTools heartbeat URL from `~/.config/pagerpete/backup.env`.

macOS privacy controls stop launchd jobs from reading external volumes like `/Volumes/Ext`, so the job never touches the repo. `make install-leads-backup` copies the script, `wrangler.jsonc` and the repo's wrangler version to `~/.local/share/pagerpete-leads-backup/` on the internal disk. The LaunchAgent runs that copy, so no Full Disk Access grant is needed. Re-run the install after you change the script or `wrangler.jsonc`, or bump wrangler.

Install or refresh (owner Mac):

```sh
export PATH=/opt/homebrew/bin:$HOME/.local/bin:$PATH
cd /Volumes/Ext/pagerpete-public && make install-leads-backup
launchctl kickstart -k gui/$(id -u)/com.pagerpete.leads-backup
tail -n 3 ~/Library/Logs/pagerpete-leads-backup.log
```

Restore a weekly file into a **scratch local** D1 (after unzipping):

```sh
gunzip -k ~/Backups/pagerpete-leads/leads-YYYYMMDDTHHMMSSZ.sql.gz
npx wrangler d1 execute pagerpete --local --file ~/Backups/pagerpete-leads/leads-YYYYMMDDTHHMMSSZ.sql
```

These backups hold personal contact data: keep FileVault on, folder mode 700, file mode 600. Heartbeat setup: [uptime-monitoring.md](uptime-monitoring.md).

## Long-term archival

Time Travel does not replace off-site archives beyond the 7/30-day window. The weekly Mac export above covers leads; for full-database archives beyond that, use Cloudflare’s [D1 export to R2 via Workflows](https://developers.cloudflare.com/d1/reference/time-travel/#export-d1-into-r2-using-workflows) pattern (out of scope for automated deploy this round).
