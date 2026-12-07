# Why this structure (public example)

Pager Pete is a small personal site meant to read as a tidy public Worker app you could copy, not a framework demo.

## Shape

| Layer | Why |
|-------|-----|
| Cloudflare Worker + `public/` static | One deployable unit; HTML/CSS/JS stay readable without a bundler for the page shell. |
| D1 for rollups only | Board data is probe-derived; no KV, no third-party analytics tags. |
| `make check` as the gate | Same lint/types/Vitest/`test-web`/site/dry-run path locally and in CI. |
| Race split: `race-engine` / `race-wallet` / `race-view` / `race-game` | Pure odds/settlement is unit-tested without DOM; the stage machine listens to `pp-live` only. |
| Tokens in `tokens.css` | One source for colour, type, space, safe-area; pages link tokens before `site.css`. |

## Betting rules (RPC Game)

- **Flat sprint:** lowest live `latency_ms` wins; down / rate-limited / wrong-chain runners are scratched. Photo finish within `PHOTO_FINISH_MS`.
- **Odds** from recent absolute ping samples (player-favourable `PLAYER_PAYOUT_K`); form cards show gear, going, and dual-gear mood.
- **Open staking** when the track is not stale/quota-closed and `betsOpen(...)` allows the stage (OPEN, LOCKED and RESULT; not while RUNNING).
- **No Place bet button.** Chips tapped onto a lane stay pending (returnable, or **Clear bets** under the form) until the minute clock hits zero. When the next probe arrives, `onNewSnapshot` locks them (`lockLanes`) at the odds that were on screen, *before* switching to the new snapshot, so bets stay blind, then the 10s race runs.
- Settlement uses a **newer** `/api/live` snapshot than the bet’s `raceKey`; void window is `SETTLE_VOID_AFTER_MS` in `race-engine.js`.
- Credits live in `localStorage` (`pp-race-v1`) only — not on the server.

## Fixtures / no-network demos

On `localhost` / `127.0.0.1`, `?fixtures=ok|degraded|burn|stale|photo` loads `public/dev/fixtures/live-*.json`. Production `/dev/*` returns 404.

## Perf / a11y notes (Lighthouse)

**Measured 2026-11-26** (Lighthouse 13.6.0 vs https://pagerpete.com/): mobile and desktop all **100** (Performance / Accessibility / Best Practices / SEO). CLS **0** both form factors. Full write-up and HTML reports: [lighthouse.md](lighthouse.md).

Gates that keep scores honest between runs:

- **LCP:** hero portrait is responsive WebP with width/height; display font preloaded; race board lazy-starts when `#board` is near.
- **CLS:** CV baked into HTML (`make cv`); stamped `?v=` assets; no late layout from race shell until mount.
- **a11y:** Playwright + axe WCAG 2.1 A/AA on every page in `make tour-gate`; skip links, FAQ `<details>`, race live region.
- **Gzip budgets:** `scripts/site-weight.mjs` / `make site` fail oversized pages/JS.

Re-check mobile + desktop Lighthouse after large CSS/JS changes; capture evidence under `docs/verification/`.

## Publish posture

Source and gates are **ready to publish**. Remaining owner steps: flip GitHub repo visibility to public, confirm Scorecard/CodeQL badges render anonymously, optionally set the GitHub homepage to `https://pagerpete.com`. Do not invent scanner grades.
