# Changelog

Notable public-facing changes for [pagerpete.com](https://pagerpete.com). Format inspired by Keep a Changelog.

## 2026-12-20 — CapEx case study desk lens

- The US AI data centre map now carries a modelled systematic-desk overlay: research GPU hours versus production colo, L1/L2/L3 feed tiers, pod chargeback, reservation break-even and dollar-per-million-messages, with public list prices and labelled assumptions.

## 2026-12-16 — US AI data centre case study

- New case study at `/case-studies/ai-datacentres/`: interactive 3D night-lights map of the US plus prerendered tables for 41 US AI mega-campuses (Epoch, EIA, Census, curated events), with CSV/JSON download.
- Linked from the homepage with a static thumbnail; added to `sitemap.xml`.
- Polish: story-order section titles, `$bn` metric formatting, drop empty ticker/market clutter, money before globe.
- Homepage: case study replaces the sample-record picker (nav "Case Study"); compliance trimmed to three cards; serif stat blocks, rounder panels, space above section dividers; no one-word last lines.

## 2026-12-16 — Fractional data engineer for funds

- Homepage repositioned for hedge funds, quant teams and small finance firms: Peter works as their fractional data engineer, and everything he builds belongs to the client, in the client's own accounts.
- Three monthly plans published at `/#pricing`: Feed (from $3,950), Desk (from $7,950) and Exclusive ($19,500). No minimum term or notice period, and a cap on how many clients he takes at once.
- Ticker mapping, point-in-time history and a compliance pack are standard on every plan. Pilot and trial wording removed.
- `/sre/` now links to Data for Funds and points data questions at the plans.

## 2026-12-14 — Homepage swap

- Data for AI is now the site homepage at `/`. The previous SRE/DevOps home (latency board, CV, on-call) moves to `/sre/`.
- `/ai` and `/ai/` 301 to `/`; sample downloads stay under `/ai/sample/…`. `/cv`, `/status`, `/runbook`, `/postmortems` and `/SRE` point at `/sre/` (or `/sre/#cv`).

## 2026-12-13 — Custom data feeds

- Data for AI page reframed from LLM training data to custom data feeds: new "Feeds I Build" section, structured-feed pipeline stages, paid pilot and a private-data question.
- Home page: short "Custom Data Feeds" section after the track record, linking to `/ai/`.

## 2026-12-13 — AI CTA + Title Case labels

- Data for AI closing CTA title: "What Data Is Your Model Missing?" (was "What's your model still guessing?").
- Data for AI page: stat, card and section titles in Title Case (tiny words lowercase), e.g. "No Hires", "Hosting on Me", "Sample Before You Sign".
- Buttons and pills site-wide: "Book a Call", "See Sample Data", "How to Pay", "US Central Hours". Prose is unchanged.

## 2026-12-11 — Booking copy

- Booking buttons now say "Book a call" (dropped "20-minute"); the training-data process text still mentions the 20-minute call.

## 2026-12-02 — Status page retired, sound removed

- `/status/` is gone: Derby, probes and uptime live on the home page only. `/status`, `/runbook`, and `/postmortems` 301 to `/`.
- Removed all alert sound (Web Audio beeps and the Sound toggle). Recruiters page no longer shows the site nav header.

## 2026-12-01 — Location

- Location: Mexico City mentioned low-key (US Central time tooltip and the "Where are you" FAQ).

## 2026-11-30 — Sales pass, incident system retired, clean-down

- Race: balance shows `$` again (was "cr"); dropped the "credits are play money" lines.
- Booking: "Book a 20-min call" (cal.com/pagerpete/chat) in the hero, How it works, the on-call box, the FAQ and the footer.
- Sales: on-call terms spelled out (ack in 5 min, terminal in 15, up to 15 h/week hands-on, monthly rolling); one "Page Pete" CTA everywhere; payments lead with US (ACH, wire, card) then EU (SEPA, Wise); "What I cover" 6 → 4; JSON-LD offers 11 → 3; testimonials show full names.
- UX: hero paints on the first frame; phone header shows Services, CV and FAQ; race "PICK" pill no longer clipped; `race.css` loads without blocking first paint.
- Retired the incident / SLO-burn system: no incidents, error budgets, burn alerts or shift handoff. `/status/` shows the race, latency and 30-day uptime. `/runbook/` and `/postmortems/` now 301 to `/status/`.
- Removed unused surfaces: `/api/history`, `/badge/*.svg`, per-minute gas collection, the old `/toys/*` redirects and dead helpers. Worker bundle 99 → 65 KiB.
- Retired the old CTF puzzle guards: puzzle-answer hash scans (site, CV PDF, git hooks, history scan, CI), CTF path checks and puzzle-route tests. The banned-word / messaging-link scan stays.
- Migration `0006_retire_incidents.sql` drops `incidents` and `gas_hourly` (apply after deploying the Worker).
- Changelog covers notable changes only; between 2026-11-26 and this entry, ~90 commits of copy, race and lead-guard polish landed without separate entries.

## 2026-11-26 — Race / FAQ / CV pass

- Race: settle on finish so Start Race cannot brick; coins nudged left of odds; duller Place Bet / glowing Start Race + live red; Winner flag only; runway ~25% tighter and centred; player-favourable odds; ghosted RPCs stay put.
- FAQ: “Do you use AI?” (OpenClaw stays in the answer); answer max-width capped.
- CV/skills: trimmed summary/Algorand echo; skills rewrite + wiki/docs links; education/CV type system; track-record stripe matches site hairline.

## 2026-11-26 — Comment / helper-copy voice

- Rewrote AI-ish code comments, README/docs asides, and UI helper copy into plain British English (Pete voice). Marketing hero left alone.

## 2026-11-26 — Pre-publish polish (2nd pass)

- Repo marked **ready to publish** in README / AGENTS (badges still wait on Pete’s GitHub visibility flip; do not invent Scorecard grades).
- `make help` lists the full PHONY surface (scan-history, live-posture, deploy-config-check, hooks, etc.) to match AGENTS.md / CI.
- `package.json` author → Peter Gilham (aligned with LICENSE); sitemap `lastmod` restamped (postmortems stays noindex / out of sitemap by design).

## 2026-11-26 — Lighthouse + Scorecard badges

- Lighthouse 13.6.0 vs https://pagerpete.com/: mobile and desktop **100** across Performance / Accessibility / Best Practices / SEO (CLS 0). Evidence: [docs/lighthouse.md](docs/lighthouse.md), HTML under `docs/verification/lighthouse-2026-11-26/`.
- README keeps CI / CodeQL / OpenSSF Scorecard badge markdown for public publish; noted private-repo Scorecard limits until visibility flip (superseded by pre-publish polish wording above).

## 2026-11-26 — Public quality example

- Repo hygiene: GitHub slug/badges point at `petedevop/pagerpete`; `.dev.vars.example` documents Wrangler local secrets (hooks block `.env*`); `make help` lists the single `make check` gate and Linux notes.
- Data board: `/api/live` client fetch uses an 8s `AbortSignal.timeout` so a hung RPC snapshot cannot brick the UI; fixtures still work via `?fixtures=ok` on localhost.
- Race: Place Bet → Start Race one-pill flow, brick guards (`betsOpen` / `lockInFlight`), and win confetti covered in `test-web`; pure ranking/odds/settlement stays in `race-engine.js`.
- UX polish (prior same-day commits): Hire Pete / How it works gaps, FAQ equal borders, bet arrow contrast, horse stats site type, mobile Copy long-press + toast, safe-area padding.

