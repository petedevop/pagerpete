# Agents

pagerpete.com: a personal site and portfolio on a Cloudflare Worker with a D1 database (`wrangler.jsonc`, `package.json`). The repo is **public**, so never commit secrets, private notes or the voice guide.

## Pick one row, read it, stop

| You're here to… | Read |
|---|---|
| Which AI doc answers what | [`docs/ai/INDEX.md`](docs/ai/INDEX.md) |
| Plan, review or diagnose (Claude) | [`docs/ai/CLAUDE.md`](docs/ai/CLAUDE.md) |
| Run or write a build plan (Cursor Composer) | [`docs/ai/plans/README.md`](docs/ai/plans/README.md) (plans are git-ignored) |
| What has to pass before a push or deploy | [`GATE.md`](GATE.md) |
| How the site is built | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| Ship, roll back, operate | [`docs/deploy.md`](docs/deploy.md), [`docs/runbook.md`](docs/runbook.md) |
| Any other doc | [`docs/README.md`](docs/README.md) |
| Setup, secrets, contribution rules | [`CONTRIBUTING.md`](CONTRIBUTING.md) |

## Non-negotiables

- **Setup:** `make install` (runs `npm ci`; Node 26, see `.nvmrc`). Secrets go in `.dev.vars`, never committed.
- **Gate:** `make check` once at the end of a change; the full list is in [`GATE.md`](GATE.md). `make slow` runs the macOS-only checks CI skips.
- **Deploy:** a push to `main` runs CI, then `.github/workflows/deploy.yml` deploys to production. Pushing is deploying. Details in [`docs/deploy.md`](docs/deploy.md).
- **`docs/ai/` is scanned** (`make scan-docs`) for banned words, phone/postal patterns and private repo references. Keep it clean.

## Git rule (canonical)

Rebase on latest `main`, commit straight to `main`, run the gate before every push, never force-push, never `--no-verify`. Branch/PR only when Pete asks.

## Voice rule (canonical)

Before writing prose in Pete's voice (site copy, CV, case studies, outreach), read `/Volumes/Ext/voice/voice.md` (British English). It is private: never copy it into the repo. The local Cursor rule `.cursor/rules/voice.local.mdc` is git-excluded and must stay untracked.
