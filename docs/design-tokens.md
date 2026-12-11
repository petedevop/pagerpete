# Design tokens

The site's colours, type and spacing live in `public/css/tokens.css`. Link it before `site.css` on every page.

## Personalising the look

Edit only `tokens.css` for fonts, colours, spacing, radii, motion and breakpoints. Semantic tokens (`--bg`, `--text`, `--accent`, …) remap for light mode inside `@media (prefers-color-scheme: light)` using `var()` — do not add raw hex outside the first `:root` block.

| Goal | Token |
|------|--------|
| Page background / text | `--bg`, `--text`, `--text-muted` |
| Accent | `--accent-dark`, `--accent-light`, `--accent` |
| Status colours | `--status-ok`, `--status-warn`, `--status-crit` |
| Type | `--font-display`, `--font-body`, `--font-meta`, `--text-*` |
| Layout grid | `--grid-columns`, `--grid-gutter`, `--grid-margin`, `--grid-max` |
| Header / hero blur | `--blur-header`, `--blur-hero`, `--hero-drift` |
| Border width | `--border-w` (use it for every 1px border) |
| Translucent accent and surface | `--accent-a70`, `--accent-a35`, `--accent-a22`, `--surface-a70`, `--surface-a55` (the colour mixed with transparent at that percentage) |

Breakpoints (fixed, documented in `tokens.css`): 600px, 1024px, 1360px.

## Fonts

Self-hosted WOFF2 files under `public/fonts/` are built with `python3 scripts/build-fonts.py` (requires `fonttools` + `brotli`). CSS family names are **Site Display**, **Site Sans** and **Site Mono** — not the upstream family names.

Preload only the display font in HTML. Other cuts load from `@font-face` in `tokens.css`.

## Components

Shared chrome (header, footer, `.btn`, `.row-list`, …) is in `site.css`. The home and recruiters-style pages share one header and nav block there, scoped with `:is(.page-home, .page-recruiters)`; only each page's own Page Pete button stays in `home.css` or `pages.css`. The dev specimen at `/dev/template.html` shows the baseline components.

## Legacy aliases

Integration removed temporary legacy aliases; use semantic tokens from `tokens.css` only.

## RPC Game (browser)

Race UI tokens live beside status colours in `tokens.css`:

| Token | Role |
|-------|------|
| `--race-lead-glow` | Leader marker emphasis (transform/opacity animation only) |

Timing is driven by the existing `/api/live` poll (~1 minute) and `nextPollAt()` lock countdown — no extra network calls. Modules: `race-engine.js` (pure ranking/odds/settlement), `race-wallet.js` (`pp-race-v1` storage), `race-view.js` (DOM shell), `race-game.js` (stage machine, listens for `pp-live` on home and status).
