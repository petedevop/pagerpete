# Changelog

Notable public-facing changes for [pagerpete.com](https://pagerpete.com). Format inspired by Keep a Changelog.

## 2026-12-31 — Ways to work, and no published fees

- The Forward Deployed homepage now says how a week can be bought: one day, two days, or five, fractional or full-time.
- Data for Funds keeps the same day shapes. Published monthly fees are gone from the pages, the meta descriptions and the structured data.

## 2026-12-31 — FDE is the homepage

- `/` is now the forward deployed engineer page. Data for Funds moved to `/data/`. `/fde/`, `/ai/` and `/training-data/` still reach the right page.
- The FDE hero is tighter, the offers lead with private AI and apps, and past work opens from one control. The map controls sit in the campus card, and next and previous keep the tour playing.
- On a wide screen the Message Pete card now lines up with the headline and the pills. The campus controls are one square icon group.
- The case study leads with money, live power and the top campuses. Flags, the desk lens and What Changed are gone. Money versus concrete is two bars.

## 2026-12-30 — AI Data Centre Weekly

- New free report at `/weekly/`: Texas building filings and a watch list, the state tax register, campuses, company filings, power and a company table, compared with the week before. Each issue also comes as a PDF, CSV and JSON, with an Atom feed.
- The case study, data room, homepage and FDE map now use data to 31 December: 80 campuses, 14.8 GW live of 35.6 GW planned.
- Page budget for research pages raised from 59 KB to 60 KB. The case study had under 100 bytes spare before it gained this week's summary. Weekly issues count as research pages.

## 2026-12-30 — The FDE page, shorter and clearer

- `/fde/` now lists what I can do for a business: data collection, databases, reports, private AI, apps and websites, and security. It says plainly that I can work in-house as well as with a client's customers.
- Shorter throughout: four past problems instead of five, a simpler map section, the weekly routine as one FAQ answer, and less space between sections.
- Homepage: the Desk plan and the delivery FAQ now mention recurring reports.

## 2026-12-28 — A page for forward deployed engineer roles

- New page at `/fde/`: why one engineer can do the whole job, how I consult and sell with clients, five client problems with what I did and what changed, the spinning data centre map, and how a week runs. It takes the warm hero and career proof from the SRE page and the layout from the homepage.

- Sharing `/fde/` now shows its own preview card, and the headline is bigger on phones.
- Fixed: a visit in the middle of a deploy could leave a browser holding on to a missing stylesheet for a year. Missing files are no longer cached.

## 2026-12-25 — Help with the rest of your tech

- Homepage: every plan now includes help with a client's website, company email, logins, backups and small apps, at no extra charge and within the plan's days. There's a line under the plans and a new FAQ answer.

## 2026-12-22 — The data room, and every Texas data centre filing

- New page, The Data Room: the eight tables behind the map, opened like spreadsheets. Sort, search, and download as CSV or Parquet with a schema. Company filings can be shown as they stood on any day. It also lists each source, including the ones turned down and why.
- The pipeline now searches Texas building filings by cost, name and owner instead of reading only the ones the campus list cites. Costs that can't be right for the floor area are flagged and left out of totals.
- New sources: the Texas register of tax-exempt data centres, which names occupants, and every proposed US generator from the EIA. SEC figures now keep each revision and the day it was filed. The seven SEC documents cited for campuses are now read too.
- Fixed: rebuilding the map wiped its change history. It now keeps every past change and adds to it.
- JavaScript budget raised from 40 KB to 42.5 KB for the data room viewer. Other pages don't load it.

## 2026-12-22 — Case study rebuilt around a map you can spin

- Homepage: the case study image is now a dotted US map with a beam per campus. Drag to spin it, or step through the campuses with Previous and Next. It loads only when you scroll near it, holds still under reduced motion, and falls back to a still image without JavaScript.
- Case study page: the map comes first, reference tables fold away, and colours match the rest of the site (amber is live, white is under construction).
- New section, How This Feed Is Built: the run behind the map in six stages (collect, crawl, parse, clean, match, check), with its own counts, the rows it dropped and why, and one campus traced from raw row to delivered row. The crawl log is a download.
- The pipeline now crawls the permits, filings and announcements cited for each campus, respects robots.txt, and checks that they name the place they are cited for. Social posts no longer count as sources, and dead links are removed.
- Data fixes, all from the 22 December sources:
  - The map had silently dropped 38 of Epoch's 79 US campuses because their addresses didn't parse. All 79 are in, and the build now stops if one can't be placed.
  - "Planned" power was really today's power, which made the build-out look 88% live. It is now the full build-out: 13.6 GW live of 35.0 GW, or 39%.
  - Seven campuses were in the wrong place, and several carried a stale status. Epoch's location and latest dated record now win.
  - The Census series was missing every March, April and September. It is complete now, and the build stops on a gap.
  - Gas plants under construction are counted as such, and the "within 50 km" figure counts only plants within 50 km.
  - SEC capex rows use the filing that first reported each quarter, and every company shows its latest one.
  - Dead source links replaced.
- Both maps show live power and what is still to be built on the same beam. Company, state and status sections share one bar that shows the same split.
- Homepage and share-card figures are now baked from the data file instead of typed by hand.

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

