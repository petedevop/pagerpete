# Architecture — pagerpete.com

Internal map of the Cloudflare Worker, static site, D1 data plane, and gates.

## Request flow

```mermaid
flowchart TB
  subgraph edge [Cloudflare edge]
    R[Custom domains: apex / www / mta-sts]
  end
  R --> W[Worker fetch handler src/index.ts]
  W -->|http + cf-ray| H2[301 to HTTPS]
  W -->|www host| WWW[301 apex canonical]
  W --> MTA[mta-sts.pagerpete.com policy only]
  W -->|GET/HEAD /api/*| API[src/api/routes.ts]
  W -->|legacy paths| REDIR[src/redirects.ts]
  W -->|production /dev/*| BLOCK[404 plain text]
  W --> ASSETS[ASSETS.fetch public/]
  ASSETS -->|css js img fonts| DIRECT[Asset rules bypass Worker]
  ASSETS -->|HTML etc.| STATIC[Static + public/_headers]
  API --> D1[(D1 pagerpete)]
  CRON[cron */1 and 7 0 * * *] --> JOBS[src/jobs/probe.ts daily.ts]
  JOBS --> D1
```

**`run_worker_first`** (see `wrangler.jsonc`): Worker runs first for `/*` except `!/css/*`, `!/js/*`, `!/img/*`, `!/fonts/*`. HTML, `/api/*`, and redirects still go through the Worker. Minified assets are served from the asset binding without invoking Worker logic, which lowers daily Worker request count while keeping document routes under Worker control.

**Trade-off (accepted):** Asset exclusions match by path only, not hostname. Static assets under `/css/`, `/js/`, `/img/`, and `/fonts/` are served from the asset binding on **apex, www, and mta-sts** without running Worker fetch logic—so there is no Worker HTTP→HTTPS redirect or www→apex redirect on those URLs (HSTS and `public/_headers` still apply). Non-asset paths on www and mta-sts still hit the Worker as before.

**Missing files are never cached for long:** Cloudflare applies `_headers` to 404s too, so `scripts/build-dist.mjs` turns each one-year wildcard rule in `public/_headers` into one rule per file that exists. The build fails if that passes Cloudflare's 100-rule limit.

## Cron flow

```mermaid
sequenceDiagram
  participant CF as Cloudflare cron
  participant W as Worker scheduled
  participant P as runProbeJobSafe
  participant D as runDailyJobSafe
  participant DB as D1

  CF->>W: */1 * * * *
  W->>P: probe job
  P->>DB: rpc_hourly upserts, live snapshot, meta
  CF->>W: 7 0 * * * UTC
  W->>D: daily job
  D->>DB: rpc_daily rollup, prune, meta
```

## HTTP routes

| Method | Path | Handler | Notes |
|--------|------|---------|--------|
| GET, HEAD | `/api/live` | `handleLiveRequest` | JSON snapshot `v: 2`; `Cache-Control: public, max-age=60, must-revalidate`; ETag / 304 |
| GET, HEAD | `/api/health` | `handleHealthRequest` | Cron freshness; `no-store` |
| GET, HEAD | `/api/*` (other) | `routes.ts` | `404` JSON `{ error: "not found" }` |
| POST | `/api/lead` | `src/api/lead.ts` | Contact form; `403` on preview hosts |
| POST | `/api/event` | `src/api/event.ts` | Cookie-free conversion tallies; `403` on preview hosts |
| GET, HEAD | `/`, `/index.html` | `ASSETS` | Static HTML; `_headers` on asset responses |
| GET, HEAD | `/security/` | `ASSETS` | Static HTML; `_headers` on asset responses |
| GET, HEAD | `/css/*`, `/js/*`, `/img/*`, `/fonts/*` | Asset binding (Worker skipped) | Content-hash `?v=` stamps |
| GET, HEAD | Legacy paths (`/cv`, `/status`, `/runbook`, `/postmortems`, `/ai`, `/fde`, `/SRE`) | `lookupLegacyRedirect` | 301 to `/sre/#cv`, `/sre/`, `/data/`, or `/` |
| GET, HEAD | `mta-sts.pagerpete.com/.well-known/mta-sts.txt` | `handleMtaStsRequest` | Plain policy; not on apex |
| * | Other methods | `methodNotAllowed` | `405` `Allow: GET, HEAD` (`Allow: POST` on the two POST routes) |

Production hostnames block `/dev/*` with Worker-generated `404` plain text. Localhost serves `/dev/fixtures/*` for UI work.

## Module map

| Area | Path | Role |
|------|------|------|
| Entry | `src/index.ts` | Fetch + scheduled; HTTPS/www redirects; asset passthrough |
| API router | `src/api/routes.ts` | `/api/*` dispatch |
| Live / health | `src/api/live.ts`, `health.ts` | Public JSON contracts |
| Leads / analytics | `src/api/lead.ts`, `lead-guard.ts`, `event.ts`, `src/analytics.ts`, `src/telegram.ts` | Form messages, per-IP limits, page-view and event tallies, optional Telegram note |
| Jobs | `src/jobs/probe.ts`, `daily.ts`, `probe-logic.ts`, `run.ts` | Cron orchestration + logging |
| D1 access | `src/db/*.ts` | All `prepare()` calls; rollups, snapshots, meta, job SQL |
| Uptime / budget | `src/slo.ts`, `budget.ts` | 30-day uptime, pipeline health, retention, free-tier projections |
| Collectors | `src/collectors/*`, `src/upstreams.ts` | RPC/head probes; upstream config loading |
| Security | `src/security-headers.ts` | Worker response headers (paired with `public/_headers`) |
| MTA-STS | `src/mta-sts.ts` | Dedicated host policy text |
| Redirects | `src/redirects.ts` | Retired page URLs |
| Types | `src/contract.ts` | `Env`, `LiveSnapshot`, API shapes |
| Static | `public/` | HTML/CSS/JS; gates in `scripts/check-site.mjs` |
| RPC Game (browser) | `public/js/race-*.js`, `public/css/race.css` | Virtual-credit race on the `/sre/` `#board`; wallet key `pp-race-v1` in `localStorage` only; input from `/api/live` via `pp-live` events (`api.js` polls with 8s fetch timeout + backoff; cache on failure). Pure logic: `race-engine.js`; DOM: `race-view.js` (shell, lanes, paint), `race-card.js` (form card, minute clock, settle board), `race-pointer.js` (credits, stakes, coin flight, PICK pill); stage machine: `race-game.js`. On `/sre/`, `main.js` lazy-loads `board.js` and starts polling when `#board` is near or ~3 s after load (not under Save-Data). Betting rules: [public-example.md](public-example.md). Lane markers: game-icons.net “horse-head” (Delapouite, CC BY 3.0) — galloping profile, no rider; see `race-view.js` |
| Capex case study (browser) | `public/js/capex-*.js`, `public/css/capex.css` | `capex-model.js` (types, measures, formatting), `capex-compute.js` (aggregates, filters, URL hash), `capex-sections.js` and `capex-render.js` (HTML; `capex-render.js` re-exports the rest). `scripts/prerender-capex.mjs` bakes the page from `content/capex/`; `capex-globe.js` is bundled into `public/js/vendor/` and loaded by `capex-page.js` |
| Capex pipeline section (build) | `scripts/lib/capex-pipeline.mjs`, `content/capex/pipeline.json` | Prerenders "How This Feed Is Built" from the run ledger (`capex/capex/ledger.py`). No browser JS. Fails if a proposed match is unreviewed. |
| Data room | `public/case-studies/ai-datacentres/data-room/`, `public/js/data-room.js`, `public/css/data-room.css`, `scripts/lib/capex-data-room.mjs` | A spreadsheet view of `content/capex/tables/`, written by `capex/capex/tables.py`. The tabs, descriptions, source register and first rows are prerendered from `datapackage.json`; each CSV is fetched when its tab is opened. |
| Homepage case study map (browser) | `public/js/home-proof.js`, `proof-map.js` | `home-proof.js` waits until the section is within 700 px of the viewport, then loads `proof-map.js` (canvas 2D renderer) and `home-map.json`. Until then, and without JS, the `home-map-*.webp` still and the baked record show. `scripts/lib/capex-home.mjs` derives the figures and map file; `scripts/build-capex-dots.mjs` makes the dot grid (`content/capex-dots.json`) |
| Page-specific CSS | `public/css/recruiters.css`, `dev.css` | `/recruiters/` and `/startups/` only (self-contained, does not load `pages.css`); `/dev/template.html` only |
| Weekly report (build) | `capex/capex/weekly.py`, `content/weekly/`, `scripts/lib/weekly.mjs`, `public/css/weekly.css` | `weekly.py` compares this week's tables with the state the last issue saved and writes `content/weekly/issues/<id>.json`. `scripts/prerender-weekly.mjs` bakes `/weekly/`, each issue, the feed, `latest.json`, `changes.csv`, the case study's "This Week" block and the sitemap entries. `scripts/generate-weekly-assets.mjs <id>` draws the share card and PDF. No browser JS |
| Weekly report (job) | `scripts/weekly.sh`, `ops/launchd/com.pagerpete.weekly.plist` | Monday 06:00 on the owner's Mac: fetch, build, cut, check, commit. Never pushes. `scripts/live-posture.mjs` fails if the live issue is over 10 days old |
| Forward deployed engineer page | `public/index.html`, `public/css/fde.css`, `public/js/fde.js` | The homepage. Built on `home.css` and `training.css`; `fde.css` adds the services grid, how I work and the work ledger. `/fde/` 301s here. Map figures are baked by `scripts/prerender-capex.mjs`. |
| Data for Funds | `public/data/index.html` | Moved from `/`. `/ai/` and `/training-data/` 301 to `/data/`. |
| CV | `public/cv/cv.json` → `scripts/prerender-cv.mjs` (+ `scripts/lib/cv-render.mjs`) → `public/sre/index.html`; PDF via `scripts/gen-cv-pdf.mjs` | Baked at build (`make cv`); browser only runs `cv-nav.js` for `#cv-role-N` links. A test fails if `sre/index.html` drifts from `cv.json` |
| Config | `config/upstreams.json` | Probed RPC list (max 12 keyless) |
| Migrations | `migrations/*.sql` | Forward-only D1 schema |
| Gates | `scripts/*`, `Makefile` | CI parity (`make check`, `make gates`) |

## D1 data inventory

| Table / key | Purpose | Retention | Public API | Private |
|-------------|---------|-----------|------------|---------|
| `rpc_hourly` | Per-endpoint hourly probe stats | 8 days (`RETENTION_HOURLY_DAYS`) | Race form, uptime | Raw rows |
| `rpc_daily` | Daily rollup per endpoint | 90 days (`RETENTION_DAILY_DAYS`) | 90-day strip, 30-day uptime | Raw rows |
| `snapshots` `live` | Materialized board JSON | Current row only | `GET /api/live` | Full JSON blob |
| `meta` | `probe` / `daily` job timestamps | N/A | `/api/health` booleans only | `last_err` text (not exposed) |
| `leads`, `lead_blocks` | Form messages; blocked or limited attempts | `lead_blocks` pruned daily | None | All rows (IP stored only as a salted hash) |
| `page_views`, `events` | Daily tallies, no cookies or IPs | `page_views` pruned daily | None | All rows |

**Decision — no rollup indexes:** Schema keeps primary keys on `(hour, endpoint_id)` / `(day, endpoint_id)` only. Read paths scan bounded windows (last 24h hourly, last 30 days daily). Adding secondary indexes would increase write amplification on every probe for marginal read savings at this scale.

## Caching and asset stamping

- **API:** `Cache-Control: public, max-age=60, must-revalidate` on `/api/live` (explicit on cache HIT/MISS/304), ETag support.
- **Static:** `public/_headers` sets long-cache for hashed assets; `make stamp` / `scripts/stamp-assets.mjs` rewrite `?v=` query params from content SHA-256.

## Observability

- Wrangler **`observability.enabled`** with head sampling (see `wrangler.jsonc`).
- **`upload_source_maps: true`** — stack traces in Workers Logs map to TypeScript after deploy.
- Cron/job failures log via `src/jobs/run.ts` (`console.error` JSON): filter `{ event: "job_failed" }` or path `/api/health` stale in saved log queries (see [runbook.md](runbook.md)).
- **`make live-posture`** / `.github/workflows/live-checks.yml` — read-only production header/DNS/TLS checks (no secrets).

## Local development

```sh
make migrate-local && make seed   # optional --scenario=
make dev                          # :8788
curl "http://localhost:8788/__scheduled?cron=*%2F1+*+*+*+*"
```

Vitest uses `@cloudflare/vitest-plugin` with `wrangler.jsonc` and `test/fixtures/schema.ts` bootstrap SQL. `test/setup-network.ts` makes any unmocked outbound request fail, so tests never reach Telegram or an RPC provider.

## Security controls (repo)

Automated gates map security choices to tests. Manual items are in [security-posture.md](security-posture.md).

| Control | Enforcement | Test / gate |
|---------|-------------|-------------|
| Strict CSP on HTML (no `unsafe-*`) | `public/_headers`, Worker API CSP | `test/security-headers.test.ts`, `scripts/check-site.mjs` |
| HSTS + header parity (Worker vs static) | `src/security-headers.ts`, `public/_headers` | `test-scripts/header-parity.test.mjs` |
| No inline script/style in shipped HTML | `scripts/check-site.mjs` | `make site` (pre-commit subset in `.githooks/`) |
| Parameterized D1 SQL | `src/db/*.ts` | `make test`, code review |
| No stray UUIDs in history | only the committed D1 `database_id` in `wrangler.jsonc` is allowed | `scripts/scan-history-scan.mjs` |
| Git history secret / PII scan | `scripts/scan-history.sh` | `make scan-history` |
| Banned-word hash guard (optional) | `scripts/lib/banned-hashes.mjs` | `make check` (skips with notice when unset) |
| Contact lead + analytics caps | `src/budget.ts`, `src/api/lead.ts` | `test/budget.test.ts`, `test/lead-analytics.test.ts` |
| `security.txt` freshness | `public/.well-known/security.txt` | `scripts/check-security-txt-expiry.mjs`, `make gates` |
| Method allow-list (`GET`/`HEAD`, plus `POST` on two routes) | `src/index.ts`, `src/http/` | `test/http-responses.test.ts`, `test/api-routes.test.ts` |
| Production blocks `/dev/*` | `src/index.ts` | `test/integration/worker.test.ts` |
| Workflow pin + permission policy | `.github/workflows/*` | `test-web/ci-guard.test.mjs`, `make lint-workflows` |
| SAST / Scorecard (on GitHub) | `codeql.yml`, `scorecard.yml` | Actions after publish |

## Known scanner ceilings

Some scores stay modest even when the repo is healthy:

- **OpenSSF Scorecard — Code-Review:** solo maintainer lands routine work on `main` without mandatory human review on every commit.
- **OpenSSF Scorecard — Maintained:** public repo age under ~90 days reads as “young” until history accumulates.
- **OpenSSF Scorecard — Branch-Protection:** depends on GitHub rulesets the owner enables at publish time (not expressible solely in this tree).
- **Mozilla Observatory / securityheaders.com:** grades reflect live Cloudflare zone settings as well as app headers; evidence belongs in `docs/verification/posture-*.md`, not assumed in docs.
- **`/dev/*`:** template and fixture files exist under `public/dev/` but the Worker returns **404** in production so scanners crawling live HTML never see them.

Scheduled GitHub workflows pause after ~60 days without repository activity — document quarterly checks in [security-posture.md](security-posture.md).

## Related docs

- [public-example.md](public-example.md) — why this layout; race rules; Lighthouse sanity notes
- [CHANGELOG.md](../CHANGELOG.md) — public release notes
- [deploy.md](deploy.md) — release checklist, migrations, secrets template
- [d1-backup-restore.md](d1-backup-restore.md) — Time Travel and export
- [runbook.md](runbook.md) — operator playbooks
- [GATE.md](../GATE.md) — ordered release gates
