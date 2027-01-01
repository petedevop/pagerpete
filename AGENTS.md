# pagerpete.com

Pete's personal site and portfolio: a Cloudflare Worker with a D1 database. This repo is **public**: no secrets, private notes, private repo names or voice guide, in files or commit messages.

- **Pushing deploys to production.** Details: [`docs/deploy.md`](docs/deploy.md).
- **Gate:** `make check` ([`GATE.md`](GATE.md)); `make slow` adds the Mac-only checks. Setup: `make install`; secrets go in `.dev.vars`.
- **Find docs:** [`docs/README.md`](docs/README.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/ai/INDEX.md`](docs/ai/INDEX.md). Contribution rules: [`CONTRIBUTING.md`](CONTRIBUTING.md).
- Read Pete's private voice guide before writing site copy, CV text or case studies. Never copy it here.
- **Playwright tour** artifacts: `tour/playwright.config.mjs` writes under `/Volumes/Ext/repos/content/screenshots/pagerpete/tour/` (`CONTENT_SCREENSHOTS_ROOT` to override). Not in git.

<!-- shared-rules:start (edit in the coordination repo) -->
## Pete's rules

- Result first, plain British English, under 120 words unless he asks for more. He dictates, so read through garbled words.
- Do what he asked and nothing extra. Mention other problems in one line.
- Settle small things yourself. Ask one question only if two readings lead to different work, or it can't be undone.
- Commit your own files on the main branch when done, and leave other agents' unfinished changes alone. Push only when he asks.
- No heavy jobs on his Mac in the daytime. Run servers in the background, and stop whatever you started.
- Run the gate once at the end. Say what you checked, where, and what you didn't.

Skills: `brief` hand work on · `prove-it` before saying "fixed" · `pete-voice` anything written as him · `mac-friendly` heavy jobs · `overnight` · `status`
Specialists: `builder` · `reviewer` · `debugger` · `copywriter`
<!-- shared-rules:end -->
