# Tour — Playwright click-through of the whole site

The one browser suite. A real browser clicks, scrolls, types, long-presses and
plays its way through every page.
Site bugs it found: [`docs/verification/tour-findings.md`](../docs/verification/tour-findings.md).

**Behaviour** (clicks, forms, race, gestures) runs on five projects:
`desktop-chromium`, `desktop-webkit`, `android` (Pixel 7), `iphone` (iPhone 15),
and `tiny` (320×568). **Layout, motion, contracts, visual** (and later UX) also
run on the measure-only projects: `android-small`, `iphone-se`, `iphone-max`,
`ipad`, `ipad-landscape`, `laptop`, `big`, `huge`, plus `desktop-firefox` on
Linux/CI (or with `TOUR_FIREFOX=1`; Playwright Firefox is broken on macOS 27).

## Commands

| Command                  | What                                                                                                                                                                                                                       |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `make tour`              | Everything across the device matrix (~8–10 min).                                                                                                                                                                           |
| `make tour-gate`         | `@gate` on **desktop Chromium only** (quiet: headless, muted). **CI browser job**; `make gates`; pre-push only with `RUN_TOUR_GATE=1`. Agents: run **once** after a real UI/routing change — not on a timer or every edit. |
| `make tour-gate-full`    | `@gate` on desktop Chromium + iPhone. Run locally as **`make slow`** (not in CI); on macOS includes the line-break checks.                                                                                                 |
| `make tour-ux`           | Fuzzy UX audit across the matrix → `.browser-verify/tour/runs/latest/ux/index.html` (soft; `UX_STRICT=1` / `AI=1` optional).                                                                                               |
| `make tour-chaos`        | Long seeded abuse runs (`SEED=1234` to replay). The gate already runs a short `@gate` chaos slice.                                                                                                                         |
| `make tour-ui`           | Playwright UI mode — watch it click, step through, re-run one test.                                                                                                                                                        |
| `make tour-report`       | Open the last HTML report (traces for failures).                                                                                                                                                                           |
| `make tour-copy`         | Home copy fit across the matrix: equal line counts per card group, no stub last lines, hero title fits. Soft (not in the gate).                                                                                            |
| `make tour-findings`     | Run the tests guarding known site bugs for real. A pass means the bug is fixed — delete its `finding(...)` line.                                                                                                           |
| `make tour-coverage`     | Tour with Chromium JS coverage → `.browser-verify/tour/runs/latest/js-coverage.md` (functions no test ran).                                                                                                                |
| `make tour-shots-update` | Accept the current look as the visual baselines.                                                                                                                                                                           |
| `make tour-clean`        | Delete `.browser-verify/tour` (runs + baselines).                                                                                                                                                                          |
| `make tour-live`         | Read-only run against https://pagerpete.com (skips `@local`; sends `x-pp-tour: 1` so page views aren't counted — needs the analytics skip deployed first).                                                                 |

Extra Playwright args: `make tour ARGS='race --project=iphone'`.

## Cloud Agent offload

Run the slow browser checks (`make slow`, and the longer `make tour` / `make tour-chaos` when needed) **asynchronously on a Grok Build macOS Cloud Agent VM**. Use macOS because the line-break checks in `make slow` are macOS-only. Keep them off the main CI gate. Trigger **manually** by default. If `make slow` has not passed in **14 days**, a lightweight staleness check may warn or start one async Cloud Agent run. Do not add a weekly cron.

The CI `browser` job may still run the lighter `make tour-gate` slice. Leave that split for later if pushes still wait on it.

## How it runs

- `make tour-prep` builds `dist/`, migrates + seeds local D1, and rotates runs.
- One tour at a time: `tour/rotate.mjs` **exits** if port **8798** is already listening (set `TOUR_FORCE=1` to override).
- Playwright starts its own `wrangler dev` on **https://127.0.0.1:8798** (https because the CSP's
  `upgrade-insecure-requests` makes WebKit rewrite http asset URLs). Telegram secrets are forced
  empty with `--var`; tests that post real leads refuse to run if `.dev.vars` exists.
- Every test gets the **hygiene** fixture (`lib/fixtures.mjs`): it fails on console errors, page
  errors, CSP violations, failed requests, HTTP ≥ 400, any third-party request, and any cookie.
  Tests opt out narrowly with `hygiene.allow({ console, status, failed })`.

## Specs

| Spec         | Covers                                                                                                                                                                                                                                                                       |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `links`      | Every link on every page; fragments; sitemap = indexable pages; `_blank` safety; file types; nav lands below the sticky header; deep links; `@external` dead links                                                                                                           |
| `presence`   | Head metadata, landmarks, required elements, 404, **inventory guard**                                                                                                                                                                                                        |
| `disclosure` | Every `<details>` (click, Enter, Space), shortcut dialog + every key, Sound toggle, race info                                                                                                                                                                                |
| `tooltips`   | Pay tip (hover/focus/tap/Escape/outside), race form card (hover/tap/Escape), `title` tips                                                                                                                                                                                    |
| `gestures`   | Copy-email click vs 480 ms hold (mouse + touch), race PICK pill drag/tap/arrows/Delete                                                                                                                                                                                       |
| `scroll`     | Home hero snap rules, full scroll of every page, layout shift on load                                                                                                                                                                                                        |
| `messages`   | Message form → local D1 (cleaned up), validation, 429/500/offline fallback, double-submit                                                                                                                                                                                    |
| `race`       | 12 races checked against the game's own engine, plus every wallet edge                                                                                                                                                                                                       |
| `layout`     | Overlap, tap targets (WCAG 2.5.8), clipping, alignment, sideways overflow                                                                                                                                                                                                    |
| `copy-fit`   | `/sre/` card groups: side-by-side boxes share a line count, last line ≥ half full, hero title lines fit (`make tour-copy`). `/` (Data for Funds) is gated: every text block at 390–1920px and 125% text, no last line under 3 words or a third of the width, card rows level |
| `visual`     | Full-page screenshots per page × scheme × project vs local baselines (`@visual`)                                                                                                                                                                                             |
| `keyboard`   | Skip link, every Tab stop visible with a focus ring, axe in open/error/result states                                                                                                                                                                                         |
| `board`      | The live board in every fixture state (ok, degraded, burn, stale) on home and status                                                                                                                                                                                         |
| `motion`     | Only transform/opacity animate (at rest, folds open, reduced motion, forced colours)                                                                                                                                                                                         |
| `contracts`  | Home blocks, hero pills, CV structure, docs-page rules, header/footer hairlines, no legacy UI                                                                                                                                                                                |
| `ux`         | Soft size / hierarchy / vitals / axe best-practice measurements per page × device (`@ux`; scored by `tour/ux-report.mjs`)                                                                                                                                                    |
| `chaos`      | Seeded monkey + post-chaos form/wallet; resize/history/two-tab/hidden/3G; fuller fuzz; short `@gate` + long `@chaos`                                                                                                                                                         |
| `attack`     | Local API / route / XSS / real iframe clickjack / static+API CSP / daily-cap 429 / wallet / headers (`@attack`; API set also `@gate`)                                                                                                                                        |

## The inventory guard

`presence.spec.mjs` lists every interactive thing on each page (buttons, details,
forms, fields, tooltips, dialogs) and compares it with `manifest.json`, where each
entry names the spec that covers it. Add a new button or tooltip and the tour fails
with _"add a tour test, then list it in tour/manifest.json"_. Regenerate keys
(keeping coverage notes, new ones become `TODO`) with:

```sh
TOUR_UPDATE_MANIFEST=1 make tour ARGS='presence --project=desktop-chromium'
```

## Artifacts (gitignored, kept small)

Everything is under `.browser-verify/tour/`:

- `runs/latest/` and `runs/previous/` — reports, traces (failures only), diffs, wrangler log.
  `tour/rotate.mjs` drops older runs before each run, so there are never more than two.
- `baselines/` — one set of visual baselines (~11 MB), replaced in place by `make tour-shots-update`.
  A missing baseline is created on first run, not failed.

`test-scripts/tour-artifacts.test.mjs` fails if any of it is ever tracked by git.

## Tags

`@gate` runs in CI · `@local` needs fixtures / local D1 (skipped by `tour-live`) ·
`@external` hits third-party sites · `@visual` screenshot comparisons.
