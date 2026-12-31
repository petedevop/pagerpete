# pagerpete.com — operator runbook

Internal playbooks for Pete.

## What the board measures

Every minute the probe job checks each public RPC in `config/upstreams.json` and records up/down and latency in `rpc_hourly`; the daily job rolls up `rpc_daily`. The live snapshot carries 30-day uptime, the last 30 probes and 24h form for the race. No incidents, error budgets or burn alerts (retired 2026-11-30). Pipeline health: **99%** of expected probe runs in 24h (1440 at `*/1`).

## Playbook: apply migration `0006_retire_incidents.sql`

Drops the retired `incidents` and `gas_hourly` tables and the `history` snapshot row.

1. Deploy the new Worker **first** (it no longer touches those tables).
2. Optional: capture a Time Travel bookmark — [d1-backup-restore.md](d1-backup-restore.md).
3. `npx wrangler d1 migrations apply pagerpete --remote` (**mutating, deletes the old incident history**).
4. Forward-only rules: [migrations/README.md](../migrations/README.md).

Local dev: `make migrate-local` applies all pending migrations.

## Saved Workers log queries (dashboard)

Use **Workers & Pages → pagerpete → Logs**. With **`upload_source_maps: true`** in `wrangler.jsonc`, stack traces de-minify to `src/` paths after deploy.

| Query / filter | Use |
|----------------|-----|
| `{ event: "job_failed" }` | Failed probe or daily cron |
| `{ event: "fetch_error" }` | Uncaught fetch handler errors |
| Path contains `/api/health` + status 503 | External stale-board signal |
| `$metadata.trigger` = `cron` | Scheduled invocations only |

## Playbook: board stale (`GET /api/health` → 503)

**Symptoms:** Landing/status banners show stale data; `/api/health` returns `"ok": false` and `"stale": true`. Probe meta `last_ok_at` older than **5 minutes** (`PROBE_STALE_MS` in `src/contract.ts`) or daily job stale per `src/api/health.ts`.

**Steps:**

1. Confirm: `curl -sS "$ORIGIN/api/health" | jq` (read-only).
2. Check Cloudflare dashboard → Workers → **pagerpete** → Logs / Cron Events for failed `scheduled` invocations (read-only).
3. Local repro: `make migrate-local && make seed && make dev`, then trigger probe via Wrangler dev scheduled hook (`/__scheduled?cron=*%2F1+*+*+*+*` — read-only against local dev).
4. If cron is not firing in production: see **Cron never runs** below.
5. If cron runs but fails: read `last_err` from D1 **`meta`** (see D1 queries below), not from `/api/health` — health only exposes a boolean `error`. Fix upstream/RPC/timeouts; no deploy needed if transient.
6. After fix, wait one probe cycle (~1 min); health should return 200.

**Do not** run mutating `wrangler d1` or `wrangler deploy` until root cause is understood.

## Playbook: endpoint permanently dead

**Symptoms:** One RPC stays **down** on the board; provider outage or URL blocked.

**Steps:**

1. Confirm with `make verify-upstreams` (spaces requests; does not touch production, but rewrites `config/upstreams.json` and writes a report under `docs/verification/`, so check the diff).
2. Edit `config/upstreams.json`: set `"enabled": false` on the dead entry **or** replace URL after provider migration.
3. Re-run `make verify-upstreams` until the endpoint passes or stays disabled.
4. Run `make schema` (schema-only upstream validation).
5. `make release` (or `make preview` → `make promote`; see [deploy.md](deploy.md)) — **mutating**; only after config is correct.
6. Update `public/dev/fixtures/live-*.json` service lists if probed set changed (same ids as config).

## Playbook: D1 quota warning

**Symptoms:** Cloudflare account email about D1 rows read/written; or approaching limits in dashboard.

**Budget model** (`src/budget.ts`, asserted in tests):

| Limit (free tier) | Projected daily use (8 RPCs) |
|-------------------|------------------------------|
| 100k rows written | ~15k (probe + daily rollup) |
| 5M rows read | ~1M |

**Steps:**

1. Read-only: inspect row growth (examples below).
2. Confirm retention job runs (`7 0 * * *` daily): prunes hourly >8d, daily >90d.
3. If writes spike: check config for added endpoints (max 12 keyless).
4. Reduce probe count only by disabling endpoints in config — do not delete D1 tables.

### Read-only D1 queries (production)


```bash
# Job freshness
npx wrangler d1 execute pagerpete --remote \
  --command "SELECT job, last_ok_at, last_err FROM meta"

# Snapshot age
npx wrangler d1 execute pagerpete --remote \
  --command "SELECT key, generated_at FROM snapshots WHERE key = 'live'"

# Hourly row count (last 24h)
npx wrangler d1 execute pagerpete --remote \
  --command "SELECT COUNT(*) AS rows FROM rpc_hourly WHERE hour >= datetime('now', '-1 day')"
```

## Playbook: Workers request quota exhausted

**Symptoms:** With **`run_worker_first`** set to `["/*", "!/css/*", "!/js/*", "!/img/*", "!/fonts/*"]`, **HTML and `/api/*`** still invoke the Worker; **CSS/JS/img/fonts** do not. At the daily Worker cap, document and API traffic fail first; heavily cached static assets may still serve. Cloudflare **429** / quota errors on pages; UI may show **SEV1: PagerPete's pager is out of quota**.

**Free tier:** 100,000 requests/day on Workers (see `src/budget.ts`). Aggressive scanners can burn this quickly.

**Steps:**

1. Read-only: Cloudflare dashboard → Workers → usage; note spike time vs cron (~720 `scheduled` runs/day plus subrequests).
2. Identify bots/scans vs legitimate traffic (check paths in logs if available).
3. **Mitigate now (Manual, dashboard):**
   - Confirm **Security → Security rules** rate limit on `/api/*` (see [security-posture.md](security-posture.md) M2).
   - Add or enable the **custom WAF block** for obvious probe paths (`.php`, `/wp-`, `/.env`, `/.git`) if not already present.
   - During an active flood only: raise **Security Level** to **I'm Under Attack**; revert after traffic normalizes.
4. Wait for UTC day rollover if the spike was transient.
5. Do **not** add crons beyond the two already configured (`*/1`, `7 0 * * *`).
6. Do **not** change DNS records without Pete. Deploying a code change rarely fixes pure quota exhaustion — plan rule changes first.

## Playbook: GitHub issue `live-check-failed`

**Symptoms:** GitHub opens or updates an issue labeled **`live-check-failed`** when scheduled **live posture** checks fail twice in a row.

**Steps:**

1. Read the issue body only as untrusted text; open the linked Actions run for the **Job summary** (failing check names) and download the **`live-posture-reports`** artifact (JSON, 7-day retention).
2. Reproduce read-only locally if the script exists: `node scripts/live-posture.mjs` (add `--expect-mta-sts` only when MTA-STS is live).
3. Classify failure: HTTP redirect, header drift vs `public/_headers`, TLS, DNS (SPF/DMARC/CAA), HTML injection (`cdn-cgi`), or `/api/health` reported separately.
4. If **header drift** after a `_headers` merge: production lags until deploy — see [deploy.md](deploy.md) (_headers deploy immediately after merge to `main`); fix forward, `make check`, then Mac deploy after owner OK.
5. If **Cloudflare zone drift**: walk M1 in [security-posture.md](security-posture.md).
6. Close the issue only after the workflow succeeds on the next scheduled run (or manual dispatch passes).

## Playbook: plain HTTP (port 80) looks wrong

**Settled baseline:** From Cloudflare, both `http://pagerpete.com/` and `http://www.pagerpete.com/` should return **301** to HTTPS with a **`cf-ray`** response header. The Worker also implements apex/www HTTP→HTTPS in code.

**If a probe reports 500 or empty body:**

1. Compare **vantage points** — run the same `curl` from a phone hotspot (no VPN) and from your usual network; see M0 in [security-posture.md](security-posture.md).
2. Capture **`cf-ray`** and **`Server`** from the failing response; if both networks fail, check Cloudflare **Rules → Overview** for port 80 / HTTP matches before opening a support thread.
3. Third opinion: Mozilla Observatory redirect test (external network).

Do not treat a single-network 500 as a site outage without step 1.

## Playbook: MTA-STS or TLS-RPT regression

**Context:** MTA-STS policy in repo is **`mode: enforce`** on `mta-sts.pagerpete.com` (`src/mta-sts.ts`). Production serves that text only after deploy; `_mta-sts` TXT must be bumped when the policy body changes. TLS-RPT and DMARC `rua` point at pete@pagerpete.com.

**Symptoms:** Mail scanner flags MTA-STS/TLS-RPT; TLS-RPT reports show unexpected failures; senders report TLS issues to Proton MX.

**Steps:**

1. DNS read-only: `_smtp._tls`, `_mta-sts`, `_dmarc` TXT values vs [security-posture.md](security-posture.md) M3.
2. Policy URL: `curl -si https://mta-sts.pagerpete.com/.well-known/mta-sts.txt` — expect **200**, `text/plain`, `mode: enforce`, Proton `mx:` lines, `max_age: 604800`; apex `https://pagerpete.com/.well-known/mta-sts.txt` must stay **404**.
3. If policy text wrong: fix `src/mta-sts.ts`, deploy after owner OK, then publish a **new** `_mta-sts` TXT `id` (do not reuse an old id).
4. Review TLS-RPT messages in Proton (filtered folder); unexplained failures may require rolling back to `mode: testing` (code change + deploy + new `_mta-sts` id).
5. Proton MX/TLS issues outside this zone — document as provider-scoped; do not rewrite MX for scanner cosmetics.

## Playbook: cron never runs

**Symptoms:** `meta.probe.last_ok_at` never updates; health always stale; no Cron Events in dashboard.

**Steps:**

1. Confirm `wrangler.jsonc` lists exactly two crons: `*/1 * * * *` and `7 0 * * *` (an unknown cron logs `unknown_cron` and runs the probe) (account free tier allows 5; this worker uses **2**).
2. Read-only: `npx wrangler deployments list` — latest deployment includes triggers.
3. Read-only: dashboard → Triggers → Cron Triggers on worker **pagerpete**.
4. If triggers missing: redeploy with deploy config after `make predeploy` (**mutating**).
5. Local: `make dev` and hit scheduled endpoint for probe job (read-only local).

## Weekly report (AI Data Centre Weekly)

`make install-weekly` runs `scripts/weekly.sh` on Mondays at 06:00 Mexico City. It needs a clean `main`, fetches every source, cuts the issue, runs `make check` and commits. **It never pushes.** Read the issue (`public/weekly/<id>/`), then push.

- Run it by hand: `make weekly-issue`. Stop the schedule: `make uninstall-weekly`.
- Log: `~/Library/Logs/pagerpete-weekly.log`. A notification says it is ready or that it stopped.
- macOS may ask once for access to the external drive. If the log stays empty or says `Operation not permitted`, allow `/bin/bash` under Privacy and Security, then run `launchctl kickstart gui/$(id -u)/com.pagerpete.weekly`.
- **Unreviewed evidence match:** add a verdict in `capex/curated/evidence_review.yaml`, then run it again.
- **Failed part way:** the tree is left as it was. Look, then commit or restore the files yourself; the job won't start on a dirty tree.
- A headline or note for an issue goes in `capex/curated/weekly_notes.yaml` under its id. To add one after the cut, edit the issue JSON's `headline` and `note`, then `make weekly` and `make weekly-assets ID=<id>`.
- Only the newest issue can be cut again.

## Blocking a spammer

1. Read the IP from the Telegram “Lead blocked” / “Lead rate-limited” note.
2. Add it to `config/lead-blocklist.json` under `ips` (exact IPv4/IPv6 or IPv4 CIDR like `203.0.113.0/24`). Countries use ISO 3166-1 alpha-2 under `countries`.
3. Commit and deploy the Worker (no new bindings).
4. Recent blocks: `make lead-blocks` (or `npx wrangler d1 execute pagerpete --remote --command "SELECT * FROM lead_blocks ORDER BY day DESC LIMIT 50"`).

Per-IP limits live in D1 (`src/api/lead-guard.ts`): 3 leads / 10 minutes and 10 / 24 hours. There is no global daily lead cap.

## Free-tier budget summary

| Resource | Limit | This worker |
|----------|-------|-------------|
| Cron triggers | 5/account | **2 used** |
| Worker requests/day | 100k | Probes + API + pages |
| D1 writes/day | 100k | ~15k projected |
| D1 reads/day | 5M | ~1M projected |
| D1 storage | 500 MB/db | Rollups, leads, page views |
| CPU ms/invocation | 10 ms | Probe job tuned |
| Subrequests/invocation | 50 | ~20/probe run |

Run `make test` — `test/budget.test.ts` fails if projections exceed assertions.

## Deploy (today)

**Default:** push to **`main`**. After **CI** (`gates` + `browser` when site paths change) is green, **Deploy** (`.github/workflows/deploy.yml`) ships shipping-path commits (`public/`, `src/`, `migrations/`, `wrangler.jsonc`, package lockfiles, `Makefile`). Docs/tests-only commits skip deploy. Needs GitHub Environment **`production`** secrets `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` (see [deploy.md](deploy.md)).

**Manual Mac path** still works: `make predeploy`, then `make preview` → `make promote` (or `make release`). Use it for anything touchy (DNS-adjacent, MTA-STS, migrations that need a D1 apply first). **Owner OK** before any mutating DNS / Email Routing step.

Post-deploy: `bash scripts/smoke.sh https://pagerpete.com` (or the workflow health smoke) and watch one probe cycle on the board at `/sre/`.

## Related

- [deploy.md](deploy.md) — release checklist
- [security-posture.md](security-posture.md) — zone, DNS, and account baseline
- [incident-response.md](incident-response.md) — severity, comms, credential compromise
- [uptime-monitoring.md](uptime-monitoring.md) — HetrixTools Telegram down-alerts + backup heartbeat
- [d1-backup-restore.md](d1-backup-restore.md) — Time Travel + weekly leads backup
- Public: [/status/](/status/), [/security/](/security/)
