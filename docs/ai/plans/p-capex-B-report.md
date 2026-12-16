# p-capex-B report (Lane B — globe map page)

**Branch:** `capex-B` (worktree `/Volumes/Ext/pagerpete-capex-B`). **Not pushed.**

## Commits

- `7071e28` — initial Lane B scaffold (fixture shell, prerender, globe bundle) from builder pass.
- _(this commit)_ — contract-aligned fixture, Worker CSP for globe page, tour/size gates, SVG charts (no inline `style`), self-hosted earth texture.

## What shipped

- `/case-studies/ai-datacentres/` with `noindex`, prerendered static sections from `content/capex/capex-map.json` (schema v1 contract per `p-capex-00-overview.md`).
- Lazy `public/js/vendor/capex-globe.bundle.js` (globe.gl + `capex-globe.js`), poster `/img/capex/globe-poster.webp`, earth `/img/capex/earth.webp`.
- `make capex`, `prerender-capex --check` in `make site`, bundle in `make dist`, `capex-poster` Playwright target.
- Tour route + `tour/specs/capex.spec.mjs` @gate; analytics path registered.

## Checks (2026-12-16)

- `make check` — green
- `PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright make tour-gate` — 79 passed

## Weights (`make size-report`, served gzip)

| Budget | Value | Cap |
|---|---|---|
| Page `case-studies/ai-datacentres/index.html` (graph, excl. lazy bundle) | 47,740 B | 51,200 B (`RESEARCH_PAGE_GZIP_BUDGET`) |
| Site `public/js/*.js` total (excl. `capex-globe.js` source) | 41,693 B | 41,984 B |
| Capex globe lazy (bundle + earth + poster) | 564,574 B | 634,880 B (`CAPEX_GLOBE_GZIP_BUDGET`) |
| `capex-globe.bundle.js` alone (raw gzip) | ~560 KB | — |
| `earth.webp` | 2.5 KB | ≤400 KB target |

## CSP

- Path block in `public/_headers` for `/case-studies/ai-datacentres/*`.
- **Worker override** in `src/index.ts` sets `CAPEX_PAGE_CSP` (`src/security-headers.ts`) because HTML is served `run_worker_first` — globe.gl requires `style-src` / `style-src-attr` `'unsafe-inline'` for canvas sizing; `worker-src 'self' blob:`; `img-src` includes `blob:`.

## Performance (local tour, desktop Chromium)

- Globe canvas visible after lazy load: **~5 s** (`capex.spec.mjs`).
- Interactive target (plan): 2 s on 2020 MacBook — not formally benchmarked this pass; bundle size dominates first load.

## Fixture / imagery notes

- `scripts/generate-capex-fixture.mjs` emits contract v1 JSON (25 sites, 12 states, all layer types).
- NASA Blue Marble download failed from this environment; `earth.webp` is a **procedural dark placeholder** (Lane C can replace with resized NASA WebP).
- Prose remains `<!-- COPY: lane C -->` placeholders only.

## Skipped / Lane C

- Homepage link, sitemap, remove `noindex`, real data swap (`p-capex-C-integrate.md`).
- `make capex-poster` against live globe for marketing OG (needs `make dev` running).

## Screenshots

Re-run after visual review: `PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright make tour ARGS='tour/specs/capex.spec.mjs --project=desktop-chromium'`; artifacts under `.browser-verify/tour/runs/latest/`.