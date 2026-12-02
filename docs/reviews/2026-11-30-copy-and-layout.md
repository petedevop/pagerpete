# Copy & layout review — pagerpete.com (2026-11-30)

Scope: home page (`public/index.html`) copy for sales strength and quality, plus a layout
pass for leftover/asymmetric bits. Reviewed in the browser at 1440×900 and 375×812.

## Verdict

The copy is better than most freelancer sites: specific prices, a concrete response
promise (ack 5 min, terminal 15 min), named employers, and numbers in the proof (25 ms p99,
99.9%, −35% cloud cost). The weaknesses are **repetition**, **voice drift** (first person
"I" vs third person "Pete"), a **pricing anomaly** that undercuts you, and **thin social
proof**. The race board is fun but pulls attention from the sale.

## What works — keep it

- **H1** "Your infrastructure, built, fixed and on call" — clear, outcome-led.
- **Lede** "I build your platform, write the code it needs, run it in production and carry
  your pager." — the strongest line on the site. It's the differentiator (SRE who also codes).
- **Prices on the page.** Filters out tyre-kickers and builds trust.
- **On-call terms block** — exactly what a CTO needs to say yes: response, hours, week one,
  RCA, overage, notice period.
- **"You deal with me directly: no sales team"** — good solo-operator positioning.
- **"Timed restore drills that prove your backups actually restore"** — concrete, memorable.

## Sales issues, by impact

1. **On-call looks underpriced, and that reads as a risk signal.** $4,950/month with up to
   15 h/week included ≈ 65 h/month ≈ $76/h, versus $950/day (~$119/h) for rescue. A buyer
   either thinks "too good to be true" or uses the retainer as cheap day-rate. Options: cut
   the included hours (e.g. 15 h/month), or raise the retainer, or say "up to 15 hours a
   week *for incidents and their follow-ups*". Your call — it's a business decision.
2. **The on-call offer is stated four times** (hero chip, offer card, on-call terms, FAQ
   "What does it cost?"). Keep it in the hero and the terms block; make the offer card a
   one-line teaser and the FAQ answer a pointer ("See *How on-call works* above").
3. **Voice drift.** Body copy is first person ("I carry your pager") but headings, nav and
   aria labels say "Pete" ("Hire Pete for", "Page Pete — send me a message"). "Page Pete" as a
   brand verb is fine for the button; elsewhere pick "I". (Fixed: services heading.)
4. **Social proof is the weakest section.** Two short, generic quotes ("solid pair of
   hands", "personable and knowledgeable"). Ask both for one sentence with a *result*
   ("cut our paging volume by half", "got us back up in 40 min at 3 a.m."). One specific
   quote beats three vague ones.
5. **No risk reversal.** Add one line under the offers: e.g. "First week of on-call: if it's
   not a fit, cancel and pay pro rata." That removes the biggest objection to a retainer.
6. **Title mismatch.** Hero says "Senior SRE & DevOps Engineer"; CV headline says
   "Infrastructure & DevOps Engineer"; OG image says "Infrastructure & DevOps Engineer".
   Pick one (SRE is the better-paid search term). The CV text lives in `public/cv/cv.json`
   (`make cv`), the OG image needs `make og`.
7. **The live race board.** Credits, PICK arrow, "how to play" — clever, but it's a game at the
   bottom of a sales page. The useful proof is "I monitor 8 RPCs every minute"; the betting
   mechanic dilutes it. Consider leading with the uptime/latency table and folding the game
   behind a "Play the race" toggle.
8. **Eyebrow "Old-school values at the speed of AI"** is abstract. Something concrete lands
   harder, e.g. "Twenty years of production, shipped at AI speed".
9. **FAQ "Do you use AI?"** — the list of tool names (OpenClaw, Cursor, Claude, ChatGPT,
   SuperGrok) reads as noise to a buyer and will date fast. The sentence that sells is
   "Your code and data never go into a third-party AI tool without your written OK."
   Lead with that and drop the brand list.
10. **Track record card 2 (Credit Suisse)** is the only one without a number. Add one
    (team size, migrations count, uptime, incidents/month) or swap for RBS/Barclays with one.
11. **Hero pills** "British English" is low value for a US buyer; "Ships with AI, reviewed by
    hand" duplicates the services eyebrow. Tests currently pin both
    (`test-web/home-structure.test.mjs`), so left as is — drop them together with the tests
    if you agree.
12. **Small copy nits**
    - Offer card price said "$4,950/month on call" under the title "On-call cover" — fixed to "$4,950/month".
    - "Incident rescue & day-rate work" is a long card title; "Rescue & day rate" fits one line.
    - Steps: "Ship and hand over" → "Build, ship, hand over" mirrors the H1 verbs.
    - FAQ "Which stacks…" is one 90-word paragraph; a 4-line list would scan better.

## Layout changes made in this pass

| Issue | Fix |
|------|-----|
| Four service cards in a 3-column grid left "Security & recovery" orphaned on its own row | Services grid is now 2×2 on desktop (`home.css`, steps/proof stay 3-up) |
| Offer chapter capped at 880px while How it works / Track record / Testimonials were 960px — edges didn't line up | Removed the 880px override; every services block shares one 960px measure |
| FAQ column hugged the longest question (≈398px), much narrower than everything around it | FAQ is a fixed 40rem column (still under the `check-faq-layout` ceiling) |
| "Crypto & nodes" reused the "Apps, AI & data" icon (leftover from a removed card) | New node-graph icon |
| Services heading "Hire Pete for" (dangling, third person) | "Three ways to work together" |

## Layout notes not changed (worth a follow-up)

- `public/css/home.css` is ~3,000 lines of layered overrides ("fourth cut ~20%", "2a: careful
  phone compact", "Sales pass…"). Several rules exist only to undo earlier ones. A
  consolidation pass (one rule per component, tokens for the spacing magic numbers) would make
  further polish much cheaper. Best done as its own task with `make tour-gate-full` per step.
- CV "PDF" pill sits to the right of the centred "CV" title, so the title block reads
  off-centre. Tests pin it outside `<details>`; a centred pill next to "Read full CV" would be
  more symmetrical.
- `.claude/launch.json` previewed the stale `dist/` build; now uses `--assets ./public` like
  `make dev`.

## Follow-up applied (same day)

Pricing kept as is. Done: on-call de-duplicated (offer card and FAQ shortened), testimonials
hidden (`config/testimonials.json` items set `approved: false`; add new ones and run
`make testimonials`), no-risk first week added (offer note + Terms), one title everywhere
("Senior SRE & DevOps Engineer": hero, CV, PDF, OG image), AI FAQ trimmed to the data-handling
promise, Credit Suisse card + CV now say 99.99% uptime, "Old-school values…" eyebrow dropped,
"Rescue & day rate", "Build, ship, hand over". Race board left unchanged pending a decision.

## CSS cleanup (same day)

The layered patches are gone. Every stylesheet is now organised by component, mobile-first,
with each selector defined once per breakpoint (a duplicate-selector scan over all sheets
finds none).

| File | Before | After | Notes |
|------|-------:|------:|-------|
| `home.css` | 2,976 lines | ~2,060 | 10 sections in page order; `order` props that restated DOM order, dead `.hero-compose …pay-tip` rules, phone pay-tip rules for hidden pills, and same-range overrides removed. Section spacing is three tokens (`--section-pad`, `--section-gap`, `--card-pad`). CV fold moved to `cv.css`, 404 to `pages.css`. |
| `race.css` | 1,922 | ~1,640 | 9 sections (title pill → track → lanes → PICK pill → form card → stages → motion). Dead phone flex block, duplicate lane grids, "B37 block" removed; one lane grid per breakpoint, mobile-first. |
| `cv.css` | 314 | ~555 | Now owns the whole CV section (was split across two files). |
| `site.css` / `pages.css` / `status.css` | | | Unused `sev*`, `budget-*`, `doc-panel*`, `.muted`, `.mono`, `.logo`/`.tile` selectors removed. |

Served CSS (gzip, minified): 21.6 KB → 19.1 KB. The 404 page no longer loads `home.css`.

**Verified identical** with a computed-style + geometry snapshot of every element (and
pseudo-element) on all four pages × 12 viewports (320–1920) × dark/light × closed/open
states, plus the race game in 6 states (open, info, staked, locked, running, result) × 5
viewports × 2 themes on home and status. The only intended visual changes:
- "How to pay" pill is the same height as its neighbours (was 12px taller).
- FAQ items and service cards share one card padding (FAQ ~1–2px roomier per item on desktop).
- Education: institution and dates use the same size.
- 320px phones: header brand matches other phones.

## Still open (carried over from the earlier full review, now deleted)

- **Case studies:** turn the three Track record cards into short case studies (problem, what
  I did, measured result, stack), e.g. `/work/<slug>` pages. Adds proof and search surface.
- **"Previously at" row:** the strongest credibility line on the page is low-contrast grey;
  make it more prominent.
- **Availability line:** a dated line near the hero ("Booking engagements from January 2027")
  answers the first question buyers ask.
