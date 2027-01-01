.DEFAULT_GOAL := help

BASE ?= main

# Vitest target that `check` runs; CI passes VITEST_GATE=coverage so one run does both.
VITEST_GATE ?= test

.PHONY: help install lint format format-check typecheck wrangler-types test test-web test-scripts coverage schema site dist dryrun check predeploy dev seed migrate-local verify-upstreams scan-history cv cv-pdf cv-widows-update cv-widows-record og favicon scan-docs size-report gates hooks test-hooks tour-prep tour tour-gate tour-gate-full slow tour-ui tour-ux tour-chaos tour-report tour-shots-update tour-clean tour-findings tour-copy tour-coverage tour-live lint-workflows live-posture stamp preview promote release d1-export leads lead-blocks leads-backup install-leads-backup traffic events testimonials incidents capex capex-import weekly weekly-assets weekly-issue install-weekly uninstall-weekly capex-map-image capex-poster capex-install capex-fetch capex-build capex-check leads-install leads-check leads-fetch-sample

help:
	@echo "pagerpete.com targets (more: GATE.md, docs/deploy.md, tour/README.md)"
	@echo ""
	@echo "  Requires Node 26+ (.nvmrc). Gates run on macOS and Linux (CI is ubuntu-24.04)."
	@echo "  Optional: python3 + fonttools + brotli only for scripts/build-fonts.py."
	@echo "  Local secrets: cp .dev.vars.example .dev.vars (hooks block .env*)."
	@echo ""
	@echo "Set up and run"
	@echo "  make install              npm ci"
	@echo "  make hooks                set this clone's core.hooksPath to .githooks"
	@echo "  make dev                  wrangler dev (http://127.0.0.1:8788)"
	@echo "  make migrate-local        apply D1 migrations to the local database"
	@echo "  make seed                 seed local D1 (runs scripts/seed-local.mjs)"
	@echo "  make d1-export            export local D1 SQL to .d1-export/ (git-ignored)"
	@echo ""
	@echo "Gates"
	@echo "  make check                main gate: lint, types, tests, schema, site, dist, dry-run"
	@echo "  make coverage             Vitest with coverage thresholds (src/)"
	@echo "  make slow                 @gate tour on Chromium + iPhone; line-break checks on macOS"
	@echo "  make gates                CI checks, tour gate and workflow lint; needs a clean pushed main"
	@echo "  make lint                 biome check (lint + format, no write)"
	@echo "  make format               biome format --write"
	@echo "  make format-check         biome format (no write)"
	@echo "  make typecheck            wrangler types --check, then tsc (src/, test/)"
	@echo "  make wrangler-types       regenerate worker-configuration.d.ts"
	@echo "  make test                 build dist/, then Vitest (Worker tests)"
	@echo "  make test-web             node --test on test-web/ (site and policy tests)"
	@echo "  make test-scripts         node --test on test-scripts/ (build and script tests)"
	@echo "  make test-hooks           hook guard smoke tests (skips without .cursor/hooks)"
	@echo "  make schema               check the shape of config/upstreams.json (no network)"
	@echo "  make site                 prerender freshness checks and scripts/check-site.mjs"
	@echo "  make dryrun               wrangler deploy --dry-run"
	@echo "  make size-report          page and JS gzip sizes against budgets"
	@echo "  make scan-docs            docs/ai banned-word and PII scan"
	@echo "  make scan-history         git history secret and PII scan"
	@echo "  make lint-workflows       actionlint (+ optional zizmor) on .github/workflows"
	@echo "  make verify-upstreams     probe the live RPCs; rewrites config and writes a report"
	@echo "  make live-posture         read-only checks against production"
	@echo ""
	@echo "Build assets (these write files)"
	@echo "  make dist                 bundle the capex map, then minify public/ into dist/"
	@echo "  make stamp                content-hash ?v= on public JS, CSS and HTML"
	@echo "  make cv                   bake the CV into sre/index.html, stamp, build the PDF"
	@echo "  make cv-pdf               regenerate the CV PDF only"
	@echo "  make cv-widows-update     shrink the CV widow baseline (never adds lines)"
	@echo "  make cv-widows-record     overwrite the CV widow baseline with every current widow"
	@echo "  make testimonials         bake approved testimonials into sre/index.html, stamp"
	@echo "  make incidents            bake content/incidents/ into the SRE page, stamp"
	@echo "  make og                   regenerate public/og.png (Playwright)"
	@echo "  make favicon              regenerate public/favicon.ico (Playwright)"
	@echo ""
	@echo "Browser tour (Playwright; one at a time)"
	@echo "  make tour-prep            build dist/, migrate and seed local D1, rotate old runs"
	@echo "  make tour                 full click-through across the device matrix"
	@echo "  make tour-gate            @gate on desktop Chromium (CI browser job)"
	@echo "  make tour-gate-full       @gate on desktop Chromium and iPhone (same as slow)"
	@echo "  make tour-ux              soft UX audit with an HTML report"
	@echo "  make tour-chaos           long seeded abuse runs (SEED=... to replay)"
	@echo "  make tour-copy            copy-fit checks on card groups and text blocks"
	@echo "  make tour-coverage        tour with JS coverage; lists public/js never run"
	@echo "  make tour-findings        run known-bug tests for real (pass = fixed)"
	@echo "  make tour-ui              tour in Playwright UI mode"
	@echo "  make tour-report          open the last HTML report"
	@echo "  make tour-shots-update    accept current screenshots as visual baselines"
	@echo "  make tour-clean           delete tour runs and baselines"
	@echo "  make tour-live            read-only tour against https://pagerpete.com"
	@echo ""
	@echo "Ship (owner only; a push to main already deploys)"
	@echo "  make predeploy            clean-tree git check, make check, strict site"
	@echo "  make preview              predeploy, then upload a preview version (not live)"
	@echo "  make promote VERSION=<id> send a previewed version live, with routes and crons"
	@echo "  make release              predeploy, then deploy straight to live"
	@echo ""
	@echo "Production data (remote D1; owner only)"
	@echo "  make leads                latest 50 contact-form messages"
	@echo "  make lead-blocks          latest blocked or rate-limited senders"
	@echo "  make traffic              page views by day, page and source, 30 days"
	@echo "  make events               conversion events by day, name and UTM, 30 days"
	@echo "  make leads-backup         export the leads table to ~/Backups"
	@echo "  make install-leads-backup install the weekly launchd leads backup (macOS)"
	@echo ""
	@echo "Capex data (capex/, Python)"
	@echo "  make capex-install        create capex/.venv and install"
	@echo "  make capex-fetch          download source data"
	@echo "  make capex-build          install, fetch and build the site data"
	@echo "  make capex-check          ruff, pytest, validate the site data (needs capex-install)"
	@echo "  make capex-import         copy capex/site-data into content/capex and rebuild the page"
	@echo "  make capex                rebuild the case study page and map bundle from content/capex"
	@echo "  make capex-map-image      rebuild the night-lights map texture (downloads imagery)"
	@echo "  make capex-poster         screenshot the map poster and homepage map stills (needs make dev)"
	@echo ""
	@echo "Weekly report (docs/runbook.md)"
	@echo "  make weekly               rebuild /weekly/ from content/weekly/issues"
	@echo "  make weekly-assets ID=..  share card and PDF for one issue (Playwright)"
	@echo "  make weekly-issue         fetch, cut and commit this week's issue (never pushes)"
	@echo "  make install-weekly       Monday 06:00 launchd job (macOS)"
	@echo "  make uninstall-weekly     stop that job"
	@echo ""
	@echo "Recruiting leads tool (leads/, Python)"
	@echo "  make leads-install        create leads/.venv and install"
	@echo "  make leads-check          ruff and pytest (needs leads-install)"
	@echo "  make leads-fetch-sample   dry-run fetch of 5 rows from a public feed"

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

coverage: dist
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

capex:
	node scripts/prerender-capex.mjs
	node scripts/bundle-capex-globe.mjs
	node scripts/stamp-assets.mjs

capex-import:
	node scripts/capex-import.mjs
	node scripts/prerender-capex.mjs
	node scripts/bundle-capex-globe.mjs
	node scripts/stamp-assets.mjs

weekly:
	node scripts/prerender-weekly.mjs

weekly-assets:
	node scripts/generate-weekly-assets.mjs $(ID)

weekly-issue:
	bash scripts/weekly.sh

WEEKLY_PLIST = $(HOME)/Library/LaunchAgents/com.pagerpete.weekly.plist
install-weekly:
	@mkdir -p "$$HOME/Library/LaunchAgents"
	@sed -e "s|__HOME__|$$HOME|g" -e "s|__REPO__|$(CURDIR)|g" ops/launchd/com.pagerpete.weekly.plist > "$(WEEKLY_PLIST)"
	@launchctl bootout "gui/$$(id -u)/com.pagerpete.weekly" 2>/dev/null || true
	@launchctl bootstrap "gui/$$(id -u)" "$(WEEKLY_PLIST)"
	@echo "installed com.pagerpete.weekly (Monday 06:00 local)"

uninstall-weekly:
	@launchctl bootout "gui/$$(id -u)/com.pagerpete.weekly" 2>/dev/null || true
	@rm -f "$(WEEKLY_PLIST)"
	@echo "removed com.pagerpete.weekly"

capex-map-image:
	node scripts/build-capex-usmap.mjs

capex-poster:
	node scripts/capex-poster.mjs
	node scripts/capex-home-poster.mjs

site:
	node scripts/prerender-testimonials.mjs --check
	node scripts/prerender-incidents.mjs --check
	node scripts/prerender-capex.mjs --check
	node scripts/prerender-weekly.mjs --check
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

# CI's gates and browser jobs plus workflow lint, in one command. The git gate
# runs first and last so what passed is what is pushed.
gates:
	node scripts/deploy-git-check.mjs
	$(MAKE) scan-docs
	$(MAKE) check VITEST_GATE=coverage
	TZ=America/Mexico_City $(MAKE) test test-web test-scripts
	node scripts/check-site.mjs --strict
	$(MAKE) size-report
	$(MAKE) test-hooks
	$(MAKE) scan-history
	node scripts/check-security-txt-expiry.mjs
	$(MAKE) tour-gate
	$(MAKE) lint-workflows
	node scripts/deploy-git-check.mjs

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

check: lint typecheck $(VITEST_GATE) test-web test-scripts schema site dist dryrun

capex-install:
	$(MAKE) -C capex install

capex-fetch:
	$(MAKE) -C capex fetch

capex-build: capex-install
	$(MAKE) -C capex fetch
	$(MAKE) -C capex build

capex-check:
	$(MAKE) -C capex check

leads-install:
	$(MAKE) -C leads install

leads-check:
	$(MAKE) -C leads check

leads-fetch-sample:
	$(MAKE) -C leads fetch-sample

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
