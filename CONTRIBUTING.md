# Contributing

Thanks for looking at this repo. **[pagerpete.com](https://pagerpete.com)** is a personal site and portfolio piece, not a multi-tenant product.

## How to help

- **Issues** — bug reports, doc gaps, and gate failures are welcome. Please include steps to reproduce and, when relevant, the output of `make check`.
- **Pull requests** — not the default. This is a one-developer site: routine work lands straight on **`main`** with `make check` green. Discuss big changes in an issue first; open a PR only by arrangement.
- **Secrets** — never commit `.dev.vars` or tokens (the D1 id in `wrangler.jsonc` is fine — it isn't a secret). Start from `.dev.vars.example` (no classic `.env` — hooks block `.env*`).
- **Security** — follow [SECURITY.md](SECURITY.md); do not open public issues for sensitive findings.

## Local setup

Node **26** (see `.nvmrc`). From the repo root:

```sh
make install
make migrate-local   # optional
make seed            # optional
make dev             # http://localhost:8787
```

## Quality bar

Before you propose a change, run:

```sh
make check        # lint, types, unit/browser/script tests, site policy, dry deploy
make predeploy    # make check + strict site copy gate
```

Binding rules enforced in CI:

- **No inline scripts or styles** in shipped `public/` HTML (external assets only; JSON-LD excepted). No `style=""` attributes.
- **CSP / HSTS parity** between `public/_headers` and `src/security-headers.ts` (`test-scripts/header-parity.test.mjs`).
- **Page and JS gzip budgets** — see [GATE.md](GATE.md) and `scripts/site-weight.mjs` / `scripts/check-site.mjs`.

Browser and accessibility gates (Playwright Test + axe, desktop Chromium): `make tour-gate` (GitHub CI runs it on every site-touching push to `main`; locally it is opt-in: `RUN_TOUR_GATE=1 git push`), `make slow` to add the iPhone project, or `make tour` for everything. See `tour/README.md`.

## Layout and deploy

- Architecture and routes: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Release gate order: [GATE.md](GATE.md)
- Production deploy is owner-only ([docs/deploy.md](docs/deploy.md)); contributors do not need Cloudflare credentials to land doc or code fixes.

## Licence

Source code is [MIT](LICENSE). Site copy, branding, and CV remain all rights reserved — [CONTENT-LICENSE.md](CONTENT-LICENSE.md).