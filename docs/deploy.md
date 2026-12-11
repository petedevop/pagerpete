# Deploy checklist — pagerpete.com

**Mutating** steps change Cloudflare state. **Read-only** steps do not.

## Before you start

- [ ] **Read-only:** Confirm you are logged in: `npx wrangler whoami`
- [ ] **Never** modify or delete any DNS record in this runbook without Pete's explicit OK.
- [ ] **Stop and ask Pete** if `pagerpete.com` or `www.pagerpete.com` already has **A**, **AAAA**, or **CNAME** records you did not create for this worker. Custom domains in `wrangler.jsonc` must match reality.
- [ ] Repo stays free of secrets: no tokens or `.dev.vars` committed. (The D1 `database_id` in `wrangler.jsonc` is committed on purpose — it is not a secret.)

## One-time setup (mutating)

1. `npx wrangler login`
2. `npx wrangler d1 create pagerpete` — put the returned **database_id** in `wrangler.jsonc` and commit it.
3. `npx wrangler d1 migrations apply pagerpete --remote` (**mutating**)

   `0006_retire_incidents.sql` drops old tables: deploy the Worker first, then apply it (see [runbook.md](runbook.md)). Time Travel bookmarks: [d1-backup-restore.md](d1-backup-restore.md).

## CI auto-deploy (default — this is how the site ships)

**Push to `main`. That is the deploy.** Nobody (human or agent) needs to run `make release` for a normal change.

1. **CI** runs on the push: `gates` (lint, types, unit/web/script tests, schema, site copy, dist, dry-run, history scan, size) and `browser` (Playwright @gate tour on Chromium + WebKit/iPhone, for site-touching commits) **in parallel**, about 4 minutes.
2. When the whole CI run is green, **Deploy** (`.github/workflows/deploy.yml`) ships commits that touch shipping paths (`public/`, `src/`, `migrations/`, `wrangler.jsonc`, `package.json` / lockfile, `Makefile`), then checks `/api/health` and runs `scripts/smoke.sh` against production. Docs/tests-only commits skip deploy.
3. A red CI run ships nothing; fix forward with another push. Manual **workflow_dispatch** on Deploy re-ships the current `main`.

Watch it with `gh run watch` or `gh run list -L 5`.

### One-time GitHub setup (owner)

1. Cloudflare → My Profile → API Tokens → Create Token → **Edit Cloudflare Workers** (or custom: Account → Workers Scripts → Edit; include this account only).
2. Repo → Settings → Environments → **`production`**:
   - Deployment branches: **main** only
   - **No required reviewers** while auto-deploy is on (reviewers would park the job)
   - Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
3. Confirm Actions can write deployments via that environment.

Both secrets are set (Deploy has shipped every green push since early December 2026).

## Manual release from the Mac (fallback only)

Use this only for something CI cannot do: DNS-adjacent work, a D1 migration that must be applied before the Worker, or GitHub Actions being down.

| Step | Kind |
|------|------|
| `make install` | read-only local |
| `make migrate-local` + `make seed` + manual UI check with `make dev` | read-only local |
| Optional: `bash scripts/smoke.sh --local http://localhost:8787` | read-only local |
| `make scan-history` | read-only git |
| **`make predeploy`** | read-only gates: **git gate first and last** (`scripts/deploy-git-check.mjs` — clean tree incl. untracked, on `main`, `HEAD == origin/main`; deploy ships what's on disk), then lint, tests, schema, site `--strict`, **`make dist`**, dry-run on **`dist/`** |
| Copy CV PDF to `public/cv/Peter-Gilham-CV.pdf` | local file |
| CV hygiene: `pdftotext public/cv/Peter-Gilham-CV.pdf - \|` scan for phone numbers or postal addresses — **fail deploy if found** | read-only |
| **`make preview`** → check the preview URL → **`make promote VERSION=<id>`** (or **`make release`** for small changes) | **mutating** |
| `bash scripts/smoke.sh https://pagerpete.com` | read-only prod |
| **Read-only:** `curl -sS https://pagerpete.com/api/health` | read-only |

### Staging: preview, then promote

For anything bigger than a copy/CSS tweak, look at the exact build on Cloudflare before it takes traffic:

1. **`make preview`** — runs `make predeploy`, then `wrangler versions upload` (tagged with the git short sha). Wrangler prints a **Version ID** and a **Preview URL** (`https://<id>-pagerpete.<account>.workers.dev`). Production is untouched.
2. Open the preview URL and check it. Preview hosts share the production D1 binding, so `src/index.ts` makes them safe: the contact form returns **403** (no real leads, no Telegram ping), page views are **not** counted, and every response carries **`X-Robots-Tag: noindex, nofollow`**. Crons never run on a preview.
3. **`make promote VERSION=<id>`** — git gate, then `wrangler versions deploy <id>@100%` and `wrangler triggers deploy` (re-applies routes and crons from `wrangler.jsonc`; `versions deploy` alone does not).

Small changes can skip the preview: **`make release`** = `make predeploy` + `npx wrangler deploy`.

Preview links are public to anyone who has the URL (unguessable, not secret). Turn them off again with `"preview_urls": false` in `wrangler.jsonc` and a deploy.

### Config

`wrangler.jsonc` is the one real config, committed with the real D1 `database_id` (an identifier, not a credential: it is useless without a Cloudflare API token). The old git-ignored `wrangler.deploy.jsonc` copy and its drift check are retired; delete your local copy. `scripts/scan-history-scan.mjs` allows exactly that committed id and still flags any other UUID.

**MTA-STS hostname:** Before the first deploy whose config includes `{ "pattern": "mta-sts.pagerpete.com", "custom_domain": true }`, add **`mta-sts.pagerpete.com`** as a **Custom domain** on the Worker in the Cloudflare dashboard (Workers & Pages → pagerpete → Domains & Routes). Confirm owner OK before any DNS change. A deploy that applies a new `custom_domain` route can create DNS records automatically.

### MTA-STS enforce rollout (owner coordinates; agent does not deploy)

Policy body lives in **`src/mta-sts.ts`** (`mode: enforce`, Proton `mx:` hosts, `max_age: 604800`). Rollout order:

1. **MX/TLS preflight** — confirm live Proton MX (`mail.protonmail.ch`, `mailsec.protonmail.ch`) and TLS to those hosts match expectations (separate check).
2. **`make predeploy`** on the commit that contains the enforce policy.
3. **Deploy Worker** with owner OK: Mac `make release` / `npx wrangler deploy`, or wait for CI Deploy after push (mutating).
4. **Verify policy URL** (read-only):
   ```sh
   curl -fsS https://mta-sts.pagerpete.com/.well-known/mta-sts.txt | rg -e '^mode: enforce$' -e '^mx: mail\.protonmail\.ch$' -e '^mx: mailsec\.protonmail\.ch$' -e '^max_age: 604800$'
   curl -sS -o /dev/null -w '%{http_code}\n' https://pagerpete.com/.well-known/mta-sts.txt   # expect 404
   ```
5. **Publish `_mta-sts` TXT** at `_mta-sts.pagerpete.com` (DNS — owner only): `v=STSv1; id=<new-id>;` where `<new-id>` is a fresh token (for example `202611071400` UTC). **Bump `id` whenever `MTA_STS_POLICY` changes.** Do not point `_mta-sts` at enforce until step 4 passes.
6. **Optional live gate:** run `node scripts/live-posture.mjs --expect-mta-sts` locally or add that flag to scheduled live checks after production matches enforce.
7. **Monitor TLS-RPT** to pete@pagerpete.com for ~14 days; see [runbook.md](runbook.md) MTA-STS playbook if scanners complain.

### `public/_headers` and live posture alerts

Live checks compare production response headers to **`public/_headers` on the branch the workflow runs** (scheduled runs use **`main`** after release). **Deploy immediately after** any merge to **`main`** that changes **`public/_headers`**, or expect **`live-check-failed`** issues until production matches (typically up to ~30 minutes per failed cron window, plus the workflow’s 2-minute retry). You can pause **`live-checks.yml`** during a known migration window if needed.

## Leads, Telegram alerts and analytics

- **Migration first:** this release adds `0004_leads_page_views.sql`. Run `npx wrangler d1 migrations apply pagerpete --remote` (**mutating**) before deploying it.
- **Optional Telegram alert per lead** (**mutating**, owner only): create a bot with @BotFather, send it one message, then get your chat id from `https://api.telegram.org/bot<TOKEN>/getUpdates`. Set both secrets:
  - `npx wrangler secret put TELEGRAM_BOT_TOKEN`
  - `npx wrangler secret put TELEGRAM_CHAT_ID`
  Without them, leads are still stored in D1.
- **Read data** (read-only): `make leads` (latest 50 form messages, with UTM tags when present), `make traffic` (page views by day, page and source, last 30 days), and `make events` (conversion tallies: book clicks, CV downloads, form sends, by UTM bucket, last 30 days).

## Cron slots

This worker uses **2** of **5** free cron triggers per account:

- `*/1 * * * *` — probe job
- `7 0 * * *` — daily rollup (00:07 UTC)

Do not add a third cron without revisiting `src/budget.ts` and Pete's approval.

## CV deploy step

1. Place the site PDF at `public/cv/Peter-Gilham-CV.pdf` (not committed if large/binary policy — follow Pete's practice; path must exist before deploy).
2. Run: `pdftotext public/cv/Peter-Gilham-CV.pdf - | rg -i '(\+?\d[\d\s().-]{8,}\d|P\.?\s*O\.?\s*Box|Suite\s+\d)'` — empty output required.
3. `make site` / link check expects `/cv/Peter-Gilham-CV.pdf`.

## Wrangler commands reference

| Command | Mutating? |
|---------|-----------|
| `wrangler deploy --dry-run` (`make dryrun`) | no |
| `wrangler d1 migrations apply --local` | local only |
| `wrangler d1 execute ... --remote` | yes (writes if SQL mutates; SELECT is read-only) |
| `wrangler deploy` | yes |
| `wrangler secret delete <NAME>` | yes (remove unused bindings after deploy) |

**Worker config (template):** `compatibility_date` tracks Workers runtime defaults (see `docs/ARCHITECTURE.md`). `upload_source_maps: true` uploads source maps on deploy for Logs stack traces.

**Static assets:** Edit **`public/`**, run **`make stamp`** when content hashes should change, then **`make dist`** (also part of **`make check`** / **`make predeploy`**) to write minified **`dist/`**. Wrangler's asset directory in the committed template points at **`./dist`**; local **`make dev`** uses **`--assets ./public`**.

Run Wrangler secret commands only on the owner machine; never log secret values.

## Post-deploy

- Watch first probe cycle on [/status/](/status/).
- `/api/health` should be 200 within ~5 minutes of first successful cron.

## Rollback

- **Read-only:** `npx wrangler deployments list`
- **Mutating:** `npx wrangler rollback` (previous version) or `make promote VERSION=<older id>` — coordinate with Pete. Version tags are git short shas.
