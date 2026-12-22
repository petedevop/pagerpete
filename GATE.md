# Release gates — pagerpete.com

Ordered checks before a production deploy or a **`main`** release merge. Each step must finish with **exit code 0** unless noted.

GitHub Actions **CI** runs on **pushes to `main`** and **`workflow_dispatch`** (docs-only `docs/**/*.md` pushes are skipped — run `make check` locally). Normal work does **not** use feature branches; commit straight to **`main`** (see `.github/workflows/ci.yml` and `workflow-lint.yml`):

| Job | Environment | What it runs |
|-----|-------------|--------------|
| **`gates`** | `ubuntu-24.04` | Docs scan through size report, coverage thresholds, hook smoke tests, history scan, security.txt expiry (no Playwright) |
| **`browser`** | `ubuntu-24.04` + **`mcr.microsoft.com/playwright:v1.65.1-noble`** (digest-pinned) | `make tour-gate` (desktop Chromium), **in parallel with `gates`**, on site-touching pushes to `main`. Deploy waits for it. |

| **`workflow-lint`** | `ubuntu-24.04` | actionlint, zizmor; dependency review on public-repo PRs only |
| **`live-checks`** (`.github/workflows/live-checks.yml`) | `ubuntu-24.04` | Scheduled / manual read-only `scripts/live-posture.mjs` against production (no secrets) |
| **`Deploy`** (`.github/workflows/deploy.yml`) | `ubuntu-24.04` | After the whole **CI** run is green on a **`main`** push (or `workflow_dispatch`); skips docs/tests-only; then `/api/health` and `scripts/smoke.sh` against production |

**Kept out of CI (16 Dec 2026):** the iPhone project and the macOS line-break checks (`copy-fit`, `cv-widows`) were slow and often stuck waiting for a macOS runner. Run them locally with **`make slow`** now and then, and before big copy changes.

The **`browser`** job sets `SKIP_PW_INSTALL=1` (Chromium from the image). **`make tour-gate`** and **`scan-docs-ai`** tests run as container user **`pwuser`** via `su`; on failure CI uploads **`.browser-verify/`** as the `browser-verify` artifact.

Locally, **`make gates`** mirrors CI **`gates`** plus **`tour-gate`**, and also runs **`make lint-workflows`** (same checks as the **`workflow-lint`** job, except dependency review is CI-only on public PRs).

**History scan scope:** `make scan-history` walks **`git log -p --branches --remotes`** (reachable branch/remote history only — not stashes or `--all` ref noise). Any match on any reachable branch fails the scan.

---

## 1. Docs AI scan

```sh
make scan-docs
# or: node scripts/scan-docs-ai.mjs
```

**Proves:** `docs/ai/` has no banned words, phone/postal patterns, or private repo references.

**Pass:** Prints `ok:` summary; no `FAIL:` lines.

## 2. Standard CI gate (default TZ)

```sh
make check
```

**Proves:** Biome lint, `wrangler types --check` (env from `.dev.vars.example`), TypeScript, Vitest, `test-web`, **`test-scripts`**, upstream JSON schema, `scripts/check-site.mjs` (non-strict), Wrangler dry-run deploy.

**Pass:** All sub-targets succeed; site step prints `ok:` without `FAIL:`.

## 3. Site gate — Mexico City TZ

```sh
TZ=America/Mexico_City make check
```

**Proves:** Same as step 2 with `TZ=America/Mexico_City` (copy/date-sensitive checks).

**Pass:** Same as step 2.

## 4. Strict site copy and weight

```sh
node scripts/check-site.mjs --strict
```

**Proves:** Stricter copy rules, asset budgets (page gzip ≤ **46,080 B**, home ≤ **84,992 B**, research layout ≤ **58,368 B**, JS total ≤ **40,960 B** — see `scripts/site-weight.mjs`), link/script checks, legacy trail absent, keyframe policy.

**Pass:** Exit 0; no `FAIL:` output.

## 5. Predeploy bundle

```sh
make predeploy
```

**Proves:** Step 2 **plus** strict site pass (duplicate strict run is intentional for deploy parity), wrapped in a **git gate** (`scripts/deploy-git-check.mjs`): clean tree incl. untracked, on `main`, `HEAD == origin/main` — so commit and push before `make predeploy` / `make gates`. Skipped when `CI=true` (CI never deploys).

**Pass:** Exit 0.

## 6. Size report

```sh
make size-report
# node scripts/size-report.mjs
```

**Proves:** Per-page and JS gzip totals still fit `PAGE_GZIP_BUDGET` / `JS_GZIP_BUDGET` from `scripts/site-weight.mjs`.

**Pass:** Exit 0; budgets within limits.

## 7. Hook guards

```sh
make test-hooks
```

**Proves:** Cursor shell guard and githook path rules (`scripts/test-hook-guards.sh`).

**Pass:** Prints `hook-guards: ok`.

## 8. Git history scan

```sh
make scan-history
```

**Proves:** Reachable git history has no secret patterns, PII markers, env/dev.vars paths, or stray UUIDs other than the committed D1 `database_id` (report is commit/category/file only).

**Pass:** `scan-history: ok (no matches)`.

## 9. security.txt expiry

```sh
node scripts/check-security-txt-expiry.mjs
```

**Proves:** `public/.well-known/security.txt` `Expires` is parsed portably; warns via GitHub annotation when under 60 days; fails only after expiry.

**Pass:** `check-security-txt-expiry: ok`.

**CI `gates` job** ends here. **`browser`** runs next (same workflow file). **`workflow-lint`** runs in parallel in its own workflow.

## 10. Browser gate (Playwright Test tour, `@gate` slice)

### CV widow ratchet (`tour/specs/cv-widows.spec.mjs`)

Headless desktop **Chromium** only (muted, no new beeps). Expands every CV role `details` and skills tile, then measures each home CV bullet (`.cv-highlights li`), summary (`.cv-summary`), and education line (`.cv-edu-degree`, `.cv-edu-meta`) at **1440×900**, **1024×768**, and **390×844** using `Range.getClientRects` line merging. Multi-line blocks fail when the **last line** is under **50%** of the content width or has fewer than **four words** (single-line blocks are ignored). Offenders are checked against `test-web/cv-widow-baseline.json`: listed entries are allowed, **new** offenders fail, and stale baseline rows fail until removed — the baseline may only shrink. After fixing copy, run **`make cv-widows-update`** (never adds entries).

### Training-data copy fit (`tour/specs/copy-fit.spec.mjs`)

Desktop **Chromium** only. Opens every FAQ answer, then sweeps `/` (Data for Funds) at **390, 768, 1024, 1280, 1440, 1920** px and at **1440 px with 125% browser text** (the page column is in `rem`, so a raised default font wraps like 100%). Every prose block (hero and section ledes, card copy, FAQ answers, closing CTA) fails when its **last line** has fewer than **three words** or fills under **a third** of the width. Every three-card row that sits side by side must wrap to the **same line count**. No baseline: fix the copy. To try wording without pushing, run `make tour-gate ARGS="-g 'every text block'"`.

```sh
make tour-gate
```

**Proves:** Seeded local D1, wrangler dev over https on **127.0.0.1:8798**, the `@gate` tests of `tour/specs/` on desktop Chromium and mobile WebKit: links, page presence and inventory, page contracts, layout, motion policy, axe on every page in both schemes, load CLS, the message form and race smoke. Runs in CI's `browser` job on every site-touching push; locally opt-in in the pre-push hook (`RUN_TOUR_GATE=1 git push`). Writes under **`.browser-verify/tour/runs/latest/`**. The full suite is `make tour` (ad hoc).

**Pass:** Playwright exits 0.

**CI:** separate **`browser`** job in the Playwright container (`SKIP_PW_INSTALL=1`).

## 11. Workflow lint (local)

```sh
make lint-workflows
```

**Proves:** actionlint on `.github/workflows` (Docker image or verified release binary); optional local zizmor if installed.

**Pass:** `lint-workflows: ok`.

## One-shot local target

```sh
make gates
```

Runs: scan-docs → `make check` → `TZ=America/Mexico_City make check` → strict site → predeploy → **tour-gate** → size-report → **test-hooks** → **scan-history** → **security.txt expiry** → **lint-workflows** (`Makefile`).

**Note:** CI splits Playwright into the **`browser`** job; **`workflow-lint`** is a separate workflow but included in **`make gates`** for local parity.

## Direct commits to `main`

Routine changes ship as **push to `main`**. CI must be green on that commit; follow up with another commit if anything fails. No PR required.


## Other local commands

| Command | When |
|---------|------|
| `bash scripts/smoke.sh --local http://127.0.0.1:8787` | With `make dev` |
| `make tour` | Full Playwright Test click-through on Chromium + WebKit (desktop + mobile): links, inventory guard, disclosures, tooltips, long press/drag, scroll, message form → local D1, race game, layout, visual baselines, keyboard + axe in states. ~4 min. See `tour/README.md`. CI `browser` job runs `make tour-gate` on every site-touching push; `make slow` adds iPhone and the macOS line-break checks; the pre-push hook runs `make tour-gate` only with `RUN_TOUR_GATE=1` |
| `make tour-findings` | Runs the tests that guard known site bugs (`docs/verification/tour-findings.md`) for real: a pass means a fix closed one |
| `make live-posture` | Read-only production posture JSON (`scripts/live-posture.mjs`); `--expect-mta-sts` checks enforce policy body + apex 404 (use after deploy) |

## Live checks (GitHub Actions)

Workflow **`.github/workflows/live-checks.yml`**: cron **Mondays at 13:11 UTC** (`11 13 * * 1`), plus **`workflow_dispatch`**. No repository secrets; retries once after **2 minutes**; opens or updates a single issue labelled **`live-check-failed`** only after **two consecutive failures** in the same run; closes that issue when a run recovers.
