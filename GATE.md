# Release gates — pagerpete.com

Ordered checks before a production deploy or a **`main`** release merge. Each step must finish with **exit code 0** unless noted.

GitHub Actions **CI** (`ci.yml`) runs on **pushes to `main`** and **`workflow_dispatch`**. Pushes that touch only `docs/**/*.md` skip it, so run `make check` locally. Work goes straight to **`main`** (git rule in [`AGENTS.md`](AGENTS.md)).

| Job (workflow) | When | What it runs |
|---|---|---|
| **`site-changed`** (`ci.yml`) | Every CI run | Decides whether `browser` is needed |
| **`gates`** (`ci.yml`) | Every CI run | Steps 1 to 8 below, on `ubuntu-24.04` |
| **`browser`** (`ci.yml`) | Site-touching pushes and manual runs, in parallel with `gates` | `make tour-gate` in the digest-pinned Playwright container, as user `pwuser`; uploads `.browser-verify/` on failure |
| **`workflow-lint`** (`workflow-lint.yml`) | Pushes and PRs that touch `.github/**` | actionlint, zizmor; dependency review on public-repo PRs only |
| **`analyze`** (`codeql.yml`) | Pushes and PRs to `main`, weekly, manual | CodeQL for JavaScript/TypeScript and Actions |
| **`scorecard`** (`scorecard.yml`) | Pushes to `main`, weekly, manual | OpenSSF Scorecard |
| **`update`** (`dependency-updates.yml`) | Weekly, manual | Minor and patch npm bumps, `make format && make check`, commit to `main` or open an issue |
| **`live-posture`** (`live-checks.yml`) | Weekly, manual | Read-only checks against production (see below) |
| **`decide`**, **`deploy`** (`deploy.yml`) | After a green **CI** run on a `main` push, or manual | Skips docs/tests-only changes; deploys, then `/api/health` and `scripts/smoke.sh` against production |

Deploy waits for the whole **CI** run, not for the other workflows.

**Not in CI:** the iPhone project and the macOS-only line-break checks. Run **`make slow`** on a Mac now and then, and before big copy changes.

**`make gates`** runs steps 1 to 10 in order, between two runs of the git gate (`scripts/deploy-git-check.mjs`: clean tree, on `main`, `HEAD == origin/main`), so commit and push first.

**History scan scope:** `make scan-history` walks **`git log -p --branches --remotes`** (reachable branch/remote history only — not stashes or `--all` ref noise). Any match on any reachable branch fails the scan.

---

## 1. Docs AI scan

```sh
make scan-docs
# or: node scripts/scan-docs-ai.mjs
```

**Proves:** `docs/ai/` has no banned words, phone/postal patterns, or private repo references.

**Pass:** Prints `ok:` summary; no `FAIL:` lines.

## 2. Standard CI gate (UTC)

```sh
make check VITEST_GATE=coverage   # CI and make gates
make check                        # same, Vitest without coverage
```

**Proves:** Biome lint, `wrangler types --check` (env from `.dev.vars.example`), TypeScript, Vitest (with the coverage thresholds in `vitest.config.ts` under `VITEST_GATE=coverage`), `test-web`, **`test-scripts`**, upstream JSON schema, prerender freshness, `scripts/check-site.mjs` (non-strict), `dist/` build, Wrangler dry-run deploy.

Worker tests live in `test/`; `test/setup-network.ts` makes any unmocked outbound request fail, so mock it in the test.

**Pass:** All sub-targets succeed; site step prints `ok:` without `FAIL:`.

## 3. Test suites — Mexico City TZ

```sh
TZ=America/Mexico_City make test test-web test-scripts
```

**Proves:** The date-sensitive suites also pass outside UTC. The rest of `make check` does not depend on the zone.

**Pass:** All three suites succeed.

## 4. Strict site copy and weight

```sh
node scripts/check-site.mjs --strict
```

**Proves:** Stricter copy rules, asset budgets (page gzip ≤ **46,080 B**, home ≤ **84,992 B**, research layout and weekly issues ≤ **61,440 B**, JS total ≤ **40,960 B** — see `scripts/site-weight.mjs`), link/script checks, legacy trail absent, keyframe policy.

**Pass:** Exit 0; no `FAIL:` output.

CI then fails if the checks changed any tracked or untracked file (stale stamps or prerendered pages); `make gates` catches this with its closing git gate.

## 5. Size report

```sh
make size-report
# node scripts/size-report.mjs
```

**Proves:** Per-page and JS gzip totals still fit `PAGE_GZIP_BUDGET` / `JS_GZIP_BUDGET` from `scripts/site-weight.mjs`.

**Pass:** Exit 0; budgets within limits.

## 6. Hook guards

```sh
make test-hooks
```

**Proves:** Cursor shell guard and githook path rules (`scripts/test-hook-guards.sh`).

**Pass:** Prints `hook-guards: ok`, or `skipping` in a checkout without `.cursor/hooks` (nothing is tested then).

## 7. Git history scan

```sh
make scan-history
```

**Proves:** Reachable git history has no secret patterns, PII markers, env/dev.vars paths, or stray UUIDs other than the committed D1 `database_id` (report is commit/category/file only).

**Pass:** `scan-history: ok (no matches)`.

## 8. security.txt expiry

```sh
node scripts/check-security-txt-expiry.mjs
```

**Proves:** `public/.well-known/security.txt` `Expires` is parsed portably; warns via GitHub annotation when under 60 days; fails only after expiry.

**Pass:** `check-security-txt-expiry: ok`.

The CI **`gates`** job ends here.

## 9. Browser gate (Playwright Test tour, `@gate` slice)

### CV widow ratchet (`tour/specs/cv-widows.spec.mjs`)

Headless desktop **Chromium** on **macOS** only (muted, no new beeps), so CI skips it. Expands every CV role `details` and skills tile, then measures each home CV bullet (`.cv-highlights li`), summary (`.cv-summary`), and education line (`.cv-edu-degree`, `.cv-edu-meta`) at **1440×900**, **1024×768**, and **390×844** using `Range.getClientRects` line merging. Multi-line blocks fail when the **last line** is under **50%** of the content width or has fewer than **four words** (single-line blocks are ignored). Offenders are checked against `test-web/cv-widow-baseline.json`: listed entries are allowed, **new** offenders fail, and stale baseline rows fail until removed — the baseline may only shrink. After fixing copy, run **`make cv-widows-update`** (never adds entries).

### Training-data copy fit (`tour/specs/copy-fit.spec.mjs`)

Desktop **Chromium** on **macOS** only, so CI skips it. Opens every FAQ answer, then sweeps `/` (Data for Funds) at **390, 768, 1024, 1280, 1440, 1920** px and at **1440 px with 125% browser text** (the page column is in `rem`, so a raised default font wraps like 100%). Every prose block (hero and section ledes, card copy, FAQ answers, closing CTA) fails when its **last line** has fewer than **three words** or fills under **a third** of the width. Every three-card row that sits side by side must wrap to the **same line count**. No baseline: fix the copy. To try wording without pushing, run `make tour-gate ARGS="-g 'every text block'"`.

```sh
make tour-gate
```

**Proves:** Seeded local D1, wrangler dev over https on **127.0.0.1:8798**, the `@gate` tests of `tour/specs/` on desktop Chromium: links, page presence and inventory, page contracts, layout, motion policy, axe on every page in both schemes, load CLS, the message form and race smoke. Runs in CI's `browser` job on site-touching pushes; locally opt-in in the pre-push hook (`RUN_TOUR_GATE=1 git push`). Writes under **`.browser-verify/tour/runs/latest/`**. The full suite is `make tour` (ad hoc).

**Pass:** Playwright exits 0.

## 10. Workflow lint (local)

```sh
make lint-workflows
```

**Proves:** actionlint on `.github/workflows` (Docker image or verified release binary); optional local zizmor if installed.

**Pass:** `lint-workflows: ok`.

## Other local commands

| Command | When |
|---------|------|
| `bash scripts/smoke.sh --local http://127.0.0.1:8787` | With `make dev` |
| `make tour` | Full Playwright click-through across the device matrix. See `tour/README.md` |
| `make predeploy` | Manual releases only (`make preview`, `make release`): git gate, `make check`, strict site, git gate again. Not part of CI or `make gates`; the git gate is skipped when `CI=true` |
| `make tour-findings` | Runs the tests that guard known site bugs (`docs/verification/tour-findings.md`) for real: a pass means a fix closed one |
| `make live-posture` | Read-only production posture JSON (`scripts/live-posture.mjs`); `--expect-mta-sts` checks enforce policy body + apex 404 (use after deploy) |

## Live checks (GitHub Actions)

Workflow **`.github/workflows/live-checks.yml`**: cron **Mondays at 13:11 UTC** (`11 13 * * 1`), plus **`workflow_dispatch`**. No repository secrets; retries once after **2 minutes**; opens or updates a single issue labelled **`live-check-failed`** only after **two consecutive failures** in the same run; closes that issue when a run recovers.
