# pagerpete

[![CI](https://github.com/petedevop/pagerpete/actions/workflows/ci.yml/badge.svg)](https://github.com/petedevop/pagerpete/actions/workflows/ci.yml) [![CodeQL](https://github.com/petedevop/pagerpete/actions/workflows/codeql.yml/badge.svg)](https://github.com/petedevop/pagerpete/actions/workflows/codeql.yml) [![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/petedevop/pagerpete/badge)](https://scorecard.dev/viewer/?uri=github.com/petedevop/pagerpete)

Source for [pagerpete.com](https://pagerpete.com): the site of Peter Gilham, a fractional data engineer for funds. Hedge funds, quant teams and small finance firms pick the sources; he scrapes, cleans, maps and delivers them point-in-time into their own accounts, on a monthly plan (Feed, Desk or Exclusive) with no tie-in. The `/sre/` page keeps his DevOps and on-call work.

It's a single Cloudflare Worker with D1 on the **free tier**. It serves a fast static site, takes contact-form leads, and runs a live probe of 8 public Ethereum RPC providers every minute (uptime and latency), shown on `/sre/` as a live latency board with an optional chip-betting toy. The homepage (`/`) is the forward deployed engineer page; Data for Funds lives at `/data/`, with pricing at `/data/#pricing`; the SRE/DevOps page lives at `/sre/`.

## What's interesting here

- **$0 free-tier budget, modelled in code.** Request, CPU, D1-write and subrequest limits live in `src/budget.ts`, and tests keep the jobs under them.
- **Strict security headers.** A CSP with no inline code, plus HSTS preload, COOP/CORP and a tight Permissions-Policy, kept in sync between the Worker and static assets.
- **Live RPC race.** Every minute the fastest of 8 public Ethereum RPCs wins; 30-day uptime and latency feed the odds (`src/slo.ts`, `public/js/race-*.js`).
- **Lead protection without CAPTCHAs.** A honeypot, a same-origin check, per-IP rate limits and an editable blocklist (`config/lead-blocklist.json`), with a Telegram note when something is blocked.
- **Gates instead of hope.** Biome, TypeScript, Vitest on the Workers runtime, Playwright tours across devices, axe (WCAG 2.1 AA) and size budgets: `make check`, `make tour-gate`, `make predeploy`.

## Run it locally

Requires Node 26 (`.nvmrc`).

```sh
make install
make migrate-local
make seed
make dev            # http://localhost:8787
```

`?fixtures=1` on `/sre/` loads canned data (localhost only).

## Layout

| Path | Role |
|---|---|
| `src/` | Worker: fetch and cron handlers, API, lead form, probe and daily jobs |
| `public/` | Readable static source (HTML, CSS, JS, CV, fonts) |
| `dist/` | Minified deploy copy (git-ignored, `make dist`) |
| `migrations/` | Forward-only D1 schema |
| `config/` | Probed RPC list, lead blocklist |
| `scripts/` | Build, checks, smoke tests, backups |
| `test/`, `test-web/`, `test-scripts/`, `tour/` | Unit, policy, script and browser tests. Unit tests fail on any unmocked request |
| `docs/` | Architecture, runbook, deploy, backup and restore |

## Design

Light, minimal and type-led, with a green accent. It respects the visitor's colour scheme and `prefers-reduced-motion`, has no third-party scripts or cookies, and pages weigh about 70 KB.

## Contact

[pete@pagerpete.com](mailto:pete@pagerpete.com) · [Telegram](https://t.me/pagerpete) · [LinkedIn](https://www.linkedin.com/in/peter-gilham/) · [GitHub](https://github.com/petedevop)

## Licence

Code: [MIT](LICENSE). Site copy, branding and CV are not open content: see [CONTENT-LICENSE.md](CONTENT-LICENSE.md).
