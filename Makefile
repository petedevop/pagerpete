.DEFAULT_GOAL := help

BASE ?= main

.PHONY: help install lint format format-check typecheck wrangler-types test test-web test-scripts coverage schema site dist dryrun check predeploy dev seed migrate-local verify-upstreams scan-history cv cv-pdf cv-widows-update cv-widows-record og favicon scan-docs size-report gates hooks test-hooks tour-prep tour tour-gate tour-gate-full slow tour-ui tour-ux tour-chaos tour-report tour-shots-update tour-clean tour-findings tour-copy tour-coverage tour-live lint-workflows live-posture stamp preview promote release d1-export leads lead-blocks leads-backup install-leads-backup traffic events testimonials td-samples

help:
	@echo "pagerpete.com — common targets"
	@echo ""
	@echo "  Requires Node 26+ (.nvmrc). Gates run on macOS and Linux (CI is ubuntu-24.04)."
	@echo "  Optional: python3 + fonttools + brotli only for scripts/build-fonts.py."
	@echo "  Local secrets: cp .dev.vars.example .dev.vars (hooks block .env*)."
	@echo ""
	@echo "  make install              npm ci"
	@echo "  make check                single CI gate: lint, types, tests, site, dist, dry-run"
	@echo "  make predeploy            git gate + make check + strict site"
	@echo "  make preview              predeploy, then upload a preview version (prints its URL; not live)"
	@echo "  make promote VERSION=<id> send that previewed version live (+ routes/crons)"
	@echo "  make release              predeploy, then straight to live (skip the preview)"
	@echo "  make gates                full local release stack (see GATE.md)"
	@echo "  make format               biome format --write (src, test, scripts, test-*)"
	@echo "  make format-check         biome format (no write)"
	@echo "  make lint                 biome check (lint + format)"
	@echo "  make coverage             vitest line coverage (src/)"
	@echo "  make typecheck            wrangler types --check, tsc (src/test); check-site runs"
	@echo "                            scripts/typecheck-web.mjs on public/js"
	@echo "  make wrangler-types       regenerate worker-configuration.d.ts"
	@echo "  make test / test-web / test-scripts   Vitest · Playwright policy · Node workflow tests"
	@echo "  make schema               verify config/upstreams.json schema"
	@echo "  make site                 scripts/check-site.mjs (non-strict)"
	@echo "  make dryrun               wrangler deploy --dry-run"
	@echo "  make dev                  wrangler dev (http://127.0.0.1:8787)"
	@echo "  make migrate-local        apply D1 migrations locally"
	@echo "  make seed                 seed local D1 (optional --scenario=)"
	@echo "  make stamp                content-hash ?v= on public JS/CSS/HTML"
	@echo "  make dist                 minify public/ to dist/ (deploy asset tree)"
	@echo "  make testimonials         bake config/testimonials.json into sre/index.html (approved only)"
	@echo "  make td-samples           bake industries.json (order + first record) into /"
	@echo "  make cv / cv-pdf          bake CV into sre/index.html + PDF (cv-pdf alone regenerates PDF)"
	@echo "  make cv-widows-update     shrink CV widow baseline (remove fixed lines only)"
	@echo "  make og                   regenerate public/og.png (Playwright; after brand/tagline changes)"
	@echo "  make tour                 full Playwright click-through across the device matrix"
	@echo "  make tour-gate            @gate on desktop Chromium only (pre-push hook; quiet)"
	@echo "  make tour-gate-full       @gate on Chromium + iPhone (CI browser job and before release)"
	@echo "  make tour-ux              fuzzy UX audit + HTML report (never fails unless UX_STRICT=1)"
	@echo "  make tour-chaos           long seeded abuse runs (SEED=… to replay)"
	@echo "  make tour-ui              tour in Playwright UI mode (watch it click)"
	@echo "  make tour-report          open the last tour HTML report"
	@echo "  make tour-shots-update    accept current screenshots as visual baselines"
	@echo "  make tour-clean           wipe .browser-verify/tour (runs + baselines)"
	@echo "  make tour-findings        run the known-bug tests for real (pass = fixed)"
	@echo "  make slow                 heavy browser checks kept out of CI: @gate on Chromium + iPhone,"
	@echo "                           incl. line-break checks on macOS (run now and then)"
	@echo "  make tour-copy            line counts + stub last lines in home card groups, all sizes"
	@echo "  make tour-coverage        tour with JS coverage; lists public/js never run"
	@echo "  make tour-live            read-only tour against https://pagerpete.com"
	@echo "  make verify-upstreams     probe/schema check for config/upstreams.json"
	@echo "  make scan-docs            docs/ai banned-word scan"
	@echo "  make scan-history         git history secret/PII scan"
	@echo "  make size-report          page/JS gzip size report"
	@echo "  make lint-workflows       actionlint (+ optional zizmor) on .github/workflows"
	@echo "  make live-posture         read-only production posture checks"
	@echo "  make hooks / test-hooks   install core.hooksPath=.githooks · guard smoke tests"
	@echo "  make leads                recent contact-form leads (remote D1)"
	@echo "  make traffic              page views by day/page/source, 30 days (remote D1)"
	@echo "  make events               conversion events by day/name/utm, 30 days (remote D1)"
	@echo "  make d1-export            export local D1 SQL to .d1-export/ (gitignored)"

install:
	npm ci

lint:
	npm run lint

format:
	npx biome format --write .

format-check:
	npx biome format .

wrangler-types:
	npx wrangler types worker-configuration.d.ts --include-runtime=false --env-file .dev.vars.example

typecheck:
	npx wrangler types worker-configuration.d.ts --include-runtime=false --env-file .dev.vars.example --check
	npm run typecheck

test: dist
	npm run test

coverage:
	npx vitest run --coverage

test-web:
	node --no-experimental-webstorage --test test-web/*.test.mjs

test-scripts:
	node --test test-scripts/*.test.mjs

schema:
	node scripts/verify-upstreams.mjs --schema-only

testimonials:
	node scripts/prerender-testimonials.mjs
	node scripts/stamp-assets.mjs

incidents:
	node scripts/prerender-incidents.mjs
	node scripts/stamp-assets.mjs

td-samples:
	node scripts/prerender-td-samples.mjs
	node scripts/stamp-assets.mjs

capex:
	node scripts/generate-capex-fixture.mjs
	node scripts/prerender-capex.mjs
	node scripts/bundle-capex-globe.mjs
	node scripts/stamp-assets.mjs

capex-import:
	node scripts/capex-import.mjs
	node scripts/prerender-capex.mjs
	node scripts/bundle-capex-globe.mjs
	node scripts/stamp-assets.mjs

capex-poster:
	node scripts/capex-poster.mjs
	node scripts/capex-home-thumb.mjs

site:
	node scripts/prerender-testimonials.mjs --check
	node scripts/prerender-incidents.mjs --check
	node scripts/prerender-capex.mjs --check
	node scripts/check-site.mjs

dist:
	node scripts/bundle-capex-globe.mjs
	node scripts/build-dist.mjs

dryrun:
	npx wrangler deploy --dry-run --outdir .wrangler/dry

dev:
	npx wrangler dev --assets ./public

seed:
	node scripts/seed-local.mjs

migrate-local:
	npx wrangler d1 migrations apply pagerpete --local

verify-upstreams:
	node scripts/verify-upstreams.mjs

scan-history:
	bash scripts/scan-history.sh

scan-docs:
	node scripts/scan-docs-ai.mjs

size-report:
	node scripts/size-report.mjs

# Tour: tour/README.md. Artifacts in .browser-verify/tour/ (gitignored;
# tour/rotate.mjs keeps two runs). Extra Playwright args: ARGS='...'.
TOUR_PW = PLAYWRIGHT_BROWSERS_PATH="$${PLAYWRIGHT_BROWSERS_PATH:-$$HOME/.cache/ms-playwright}" npx playwright test -c tour/playwright.config.mjs

tour-prep: dist
	@$(MAKE) -s migrate-local seed >/dev/null
	@node tour/rotate.mjs

tour: tour-prep
	$(TOUR_PW) $(ARGS)

tour-gate: tour-prep
	$(TOUR_PW) --grep @gate --project=desktop-chromium $(ARGS)

tour-gate-full: tour-prep
	$(TOUR_PW) --grep @gate --project=desktop-chromium --project=iphone $(ARGS)

# Heavy browser checks kept out of CI so pushes stay quick: the full @gate run on
# Chromium + iPhone. On macOS this includes the copy-fit and CV widow line-break
# checks (Linux skips them). Run it now and then, and before big copy changes.
slow: tour-gate-full

# Soft UX audit across the measure matrix; builds .browser-verify/tour/runs/latest/ux/.
# Optional: AI=1 (needs ANTHROPIC_API_KEY), TOUR_UX_LIGHTHOUSE=1, UX_STRICT=1.
tour-ux: tour-prep
	$(TOUR_PW) --grep @ux $(ARGS)
	node tour/ux-report.mjs

# Long seeded monkey / spam / fuzz. Gate already runs a 20s slice via @gate in chaos.spec.
tour-chaos: tour-prep
	$(TOUR_PW) --grep @chaos --project=desktop-chromium --project=android $(ARGS)

# Home copy fit across the device matrix: side-by-side boxes share a line count,
# no stub last lines, hero title fits (tour/specs/copy-fit.spec.mjs). Soft for now.
tour-copy: tour-prep
	$(TOUR_PW) --grep @copy $(ARGS)

tour-ui: tour-prep
	$(TOUR_PW) --ui $(ARGS)

tour-report:
	npx playwright show-report .browser-verify/tour/runs/latest/report

tour-shots-update: tour-prep
	$(TOUR_PW) --grep @visual --update-snapshots=changed $(ARGS)

tour-clean:
	node tour/rotate.mjs --clean

# Full tour on Chromium with JS coverage; lists public/js functions no test ran.
tour-coverage: tour-prep
	-TOUR_COVERAGE=1 $(TOUR_PW) --project=desktop-chromium --project=android --project=tiny $(ARGS)
	node tour/coverage-report.mjs

# Run the tests that guard known site bugs (docs/verification/tour-findings.md) for real:
# a failure means the bug is still there, a pass means a fix closed it.
tour-findings: tour-prep
	@g="$$(node tour/findings-grep.mjs)"; \
	if [ -z "$$g" ]; then echo "tour-findings: no open findings (no finding(...) calls in tour/specs)"; \
	else TOUR_FINDINGS=1 $(TOUR_PW) --grep "$$g" $(ARGS); fi

tour-live:
	@node tour/rotate.mjs
	TOUR_LIVE=1 $(TOUR_PW) --project=desktop-chromium --project=iphone $(ARGS)

stamp:
	node scripts/stamp-assets.mjs

leads:
	npx wrangler d1 execute pagerpete --remote --command "SELECT id, created_at, contact, tz, country, source, utm_source, utm_campaign, need FROM leads ORDER BY id DESC LIMIT 50"

lead-blocks:
	npx wrangler d1 execute pagerpete --remote --command "SELECT * FROM lead_blocks ORDER BY day DESC LIMIT 50"

traffic:
	npx wrangler d1 execute pagerpete --remote --command "SELECT day, path, source, n FROM page_views WHERE day >= date('now', '-30 days') ORDER BY day DESC, n DESC"

events:
	npx wrangler d1 execute pagerpete --remote --command "SELECT day, name, utm_source, utm_campaign, n FROM events WHERE day >= date('now', '-30 days') ORDER BY day DESC, n DESC"

d1-export:
	@mkdir -p .d1-export
	npx wrangler d1 export pagerpete --local --output .d1-export/pagerpete-$$(date -u +%Y%m%dT%H%M%SZ).sql
	@echo "wrote SQL under .d1-export/ (gitignored)"

leads-backup:
	bash scripts/backup-leads.sh

# launchd may not read /Volumes/Ext (macOS privacy), so the job runs a copy on the
# internal disk: script + wrangler.jsonc + the repo's wrangler version. Re-run after
# changing either file or bumping wrangler.
LEADS_BACKUP_HOME = $(HOME)/.local/share/pagerpete-leads-backup
install-leads-backup:
	@mkdir -p "$(LEADS_BACKUP_HOME)" "$$HOME/Library/LaunchAgents" && chmod 700 "$(LEADS_BACKUP_HOME)"
	@install -m 700 scripts/backup-leads.sh "$(LEADS_BACKUP_HOME)/backup-leads.sh"
	@install -m 600 wrangler.jsonc "$(LEADS_BACKUP_HOME)/wrangler.jsonc"
	@[ -f "$(LEADS_BACKUP_HOME)/package.json" ] || echo '{"private":true}' > "$(LEADS_BACKUP_HOME)/package.json"
	@npm install --prefix "$(LEADS_BACKUP_HOME)" --no-audit --no-fund --silent "wrangler@$$(node -p 'require("./node_modules/wrangler/package.json").version')"
	@sed "s|__HOME__|$$HOME|g" ops/launchd/com.pagerpete.leads-backup.plist > "$$HOME/Library/LaunchAgents/com.pagerpete.leads-backup.plist"
	@launchctl bootout "gui/$$(id -u)/com.pagerpete.leads-backup" 2>/dev/null || true
	@launchctl bootstrap "gui/$$(id -u)" "$$HOME/Library/LaunchAgents/com.pagerpete.leads-backup.plist"
	@echo "installed com.pagerpete.leads-backup (Monday 09:00 local)"

gates: scan-docs
	$(MAKE) check
	TZ=America/Mexico_City $(MAKE) check
	node scripts/check-site.mjs --strict
	$(MAKE) predeploy
	$(MAKE) tour-gate
	$(MAKE) size-report
	$(MAKE) test-hooks
	$(MAKE) scan-history
	node scripts/check-security-txt-expiry.mjs
	$(MAKE) lint-workflows

hooks:
	git config core.hooksPath .githooks
	@echo "Installed git hooks: core.hooksPath=.githooks (run from repo root)"

test-hooks:
	bash scripts/test-hook-guards.sh


lint-workflows:
	bash scripts/lint-workflows.sh

live-posture:
	node scripts/live-posture.mjs

cv-pdf:
	node scripts/gen-cv-pdf.mjs

cv:
	node scripts/prerender-cv.mjs
	node scripts/stamp-assets.mjs
	node scripts/gen-cv-pdf.mjs

cv-widows-update: dist
	@$(MAKE) -s migrate-local seed >/dev/null
	node scripts/cv-widows-update.mjs

cv-widows-record: dist
	@$(MAKE) -s migrate-local seed >/dev/null
	node scripts/cv-widows-record.mjs

og:
	node scripts/generate-og.mjs

favicon:
	node scripts/build-favicon.mjs

check: lint typecheck test test-web test-scripts schema site dist dryrun

capex-install:
	$(MAKE) -C capex install

capex-fetch:
	$(MAKE) -C capex fetch

capex-build: capex-install
	$(MAKE) -C capex fetch
	$(MAKE) -C capex build

capex-check:
	$(MAKE) -C capex check

# Git gate runs first (fail fast) and last (catch anything the checks regenerated).
predeploy:
	node scripts/deploy-git-check.mjs
	$(MAKE) check
	node scripts/check-site.mjs --strict
	node scripts/deploy-git-check.mjs

# Staging: upload a version without sending traffic to it; wrangler prints a
# preview URL (*.workers.dev - no leads/page views, noindex; see src/index.ts).
preview: predeploy
	npx wrangler versions upload --tag "$$(git rev-parse --short HEAD)" --message "$$(git log -1 --format=%s | cut -c1-100)"

# Go live with a version you previewed. triggers deploy re-applies routes + crons
# from wrangler.jsonc (versions deploy alone does not).
promote:
	@test -n "$(VERSION)" || { echo "usage: make promote VERSION=<version id printed by make preview>"; exit 1; }
	node scripts/deploy-git-check.mjs
	npx wrangler versions deploy "$(VERSION)@100%" --yes
	npx wrangler triggers deploy

# Small changes: gates, then straight to live.
release: predeploy
	npx wrangler deploy
