# Tour findings

Site bugs found by `make tour`. All 17 are **fixed**. The tests that found
them now guard the fixes, and `make tour-findings` reports no open findings.

To track a new bug: add `finding(condition, "Finding: …")` at the top of the
test that exposes it (`tour/lib/fixtures.mjs`), and add a row here. The test
is then skipped as fixme. `make tour-findings` runs these tests for real; once
a fix makes one pass, delete its `finding(...)` line.

| # | Where | Finding | Fix | Guarded by |
|---|-------|---------|-----|------------|
| 1 | `public/js/keys.js` | `#keys-help` is `role="dialog"`, but Escape didn't close it, and focus didn't move in or back. | `setHelpOpen`: Escape closes; opening focuses Close; closing returns focus. | `disclosure.spec.mjs` › Escape closes the shortcut dialog and focus returns |
| 2 | `public/js/beep.js` | Sound on → off quickly (WebKit) rejected a pending `ctx.resume()` with an uncaught `InvalidStateError`. | `resume()` / `close()` rejections are caught. | `disclosure.spec.mjs` › status: p … b toggles sound |
| 3 | `public/status/index.html` | The "Race info" arrow did nothing on `/status/`: there was no `#race-info` panel. | Added the panel to `/status/` (styles already in `race.css`). | `disclosure.spec.mjs` › race info arrow … on /status/ |
| 4 | `public/js/race-view.js` (touch) | On phones, a tapped runner's form card opened mostly off screen, below the track. | After a tap, the card scrolls into view (like the pay tip). | `tooltips.spec.mjs` › tapped card is on screen |
| 5 | `public/css/race.css` (phones) | Long runner names ran into their odds at phone widths. | Phone name size and tracking restored. The name column is the same width on every row (`clamp(3.5rem, 23vw, 5.75rem)`; 3–4.25rem at ≤380px), so columns line up and names fit from 381px; smaller phones get an ellipsis instead of an overlap. | `layout.spec.mjs` › race lanes … names never run into odds |
| 6 | `/status/` load | CLS was about 0.8–1.0: the race mounted after first paint and pushed the board down 564px. | `#race-game:empty` reserves the race's height (`status.css`). CLS is now ≤ 0.003. | `scroll.spec.mjs` › layout shift on load of /status/ |
| 7 | `/security/` load | CLS was 0.14: the `68ch` column widened when the web font swapped in. | `max-width: 45.084rem` (68ch of Site Sans at 16px). CLS ≤ 0.05; the page is pixel-identical. | `scroll.spec.mjs` › layout shift on load of /security/ |
| 8 | `public/js/race-wallet.js` | `capInflatedBank` capped every wallet at 100 on each load and each race, so winnings vanished. | Wallets carry `v: 2`. Only legacy (pre-`v`) saves are capped, once, then upgraded. | `race.spec.mjs` › winnings above 100 survive the next race / a reload; `race-wallet.test.mjs` |
| 9 | `public/js/race-wallet.js` | Unparseable `pp-race-v1` set `storageBlocked` for good, so the game never saved again. | A parse error means a fresh wallet with storage kept writable; the next save replaces the bad value. Only a throwing storage falls back to memory. | `race.spec.mjs` › corrupt wallet (garbage) is repaired in storage; `race-wallet.test.mjs` |
| 10 | `public/js/race-game.js` | Start Race in RESULT replayed the ranking already on screen, so backing the shown winner always won. | One race per snapshot: in RESULT the bet locks for the next snapshot ("Next race" countdown). | `race.spec.mjs` › a bet placed after a result rides the next race |
| 11 | `public/js/race-wallet.js` | A second bet on the same runner in one race round was dropped by the `settledKeys` dedupe without payout. | Unreachable now that each snapshot races once (10). | `race.spec.mjs` › backing the same runner two races running settles both bets |
| 12 | `/` and `/status/` (axe) | Four serious/critical violations failed the CI sweep: link nested in the CV `<summary>`, CV "PDF" contrast 4.1:1, `aria-controls="race-fold-body"` on `/status/`, and BET!/lane names not containing their visible text. | PDF pill moved beside the fold (pixel-identical position). Light-mode label darkened to 5.3:1. `aria-controls` set only where the fold exists. Lanes named from their visible content; the BET! label starts with its visible text. | `keyboard.spec.mjs` › home and status pass axe at rest, axe in interactive states (`make tour-gate`) |
| 13 | `tour/lib/race.mjs` (test harness) | On iPhone (mobile WebKit) the 12-race test sometimes staked the lane *above* the one it meant (MEV Blocker → Flashbots, Flashbots → dRPC). The trace showed the tap aimed at the right lane's centre but delivered after the helper's own scroll had moved the track one lane. Not a site bug: a finger taps where the lane is drawn. | `stakeOn` re-taps until PICK points at the intended runner (up to 30s, which also outlasts a bet-free race the page's own 60s fixture poll can start mid-test), lets its scroll settle two frames before tapping PICK, and asserts the stake's runner. | `race.spec.mjs` › 12 races … @gate (iPhone ×4 clean) |
| 14 | `public/js/race-view.js` | After a race the form slot kept showing the scorecard ("Result · Winner · Net") for good instead of returning to the picked runner's form. `fillScorecard` cleared the render cache on the card, but `fillFormCard` keeps it on the card body, so the form thought it was already drawn. | `fillScorecard` clears the cache on the body too. | `race.spec.mjs` › the form keeps showing the picked horse … scorecard then restores it |
| 15 | `public/js/race-view.js` | Hovering a form-card row label showed its tip, then a late `scroll` event (from a scroll that ended just before the hover) closed it at once. | Scroll events within 150 ms of opening are ignored. | `tooltips.spec.mjs` › form card row tips use the fixed tooltip |
| 16 | `public/css/training.css` | At 200% text on phones the industry sample picker (`<select>` sized to "Customer support and AI agents") pushed `/training-data/` 50–95px sideways. | Picker and select capped at 100% of the column, long option ellipsised. | `layout.spec.mjs` › text at 200% on phones |
| 17 | `public/css/site.css` (footer) | At 320px the footer "Email" link was an 18px-tall flex item beside Copy, so it lost the inline-text exemption and failed WCAG 2.2 2.5.8. | `.email-copy-group > a` gets a 24px minimum height. | `layout.spec.mjs` › tap targets … @gate (tiny) |

**Decision 5 (settled):** blind bets. Start Race in OPEN waits for the next
probe (same as RESULT already did). Form-card “Now” is form only — tip text
says the next race uses the next minute’s ping. Guarded by
`race.spec.mjs` › Start Race locks the stake for the next probe (blind bets).
