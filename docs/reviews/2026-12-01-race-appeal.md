# RPC race: making it land with a non-technical CEO (2026-12-01)

**Problem.** A marketing reviewer didn't get the race. Today the section opens with "Ethereum RPCs" and a sentence about uptime and latency. Nothing says *horse race*, *pick one*, or *play money* until you notice the PICK arrow. The "Lock in picks" control sits above the track, before you know what you're picking.

## Verdict: keep it, reframe it — don't switch to a price race

- **Keep.** It's the only part of the site that *shows* the skill rather than claiming it: real production servers, measured every minute, the way Pete watches a client's stack. That's rare on a consultant site and worth the work already spent.
- **Don't make it an ETH price race.** Betting on price reads as crypto trading or gambling, which is a brand risk for someone selling reliability to banks and trading desks. It also stops demonstrating anything Pete does. Latency is the story; the job is to make latency *legible*.
- **Do say "play money" loudly.** "Gambling simulator" is the right mental model, but the words on the page should be *derby*, *pick*, *odds*, *play credits*. No real-money language.

## Ideas (blue sky, ranked by impact ÷ effort)

1. **A name that says horse race in two words.** Candidates:
   - **Ethereum Server Derby** (recommended: "server" is plain English, "derby" is instantly horses)
   - The RPC Derby (shorter, but "RPC" still needs explaining)
   - Ethereum Grand National / Node Derby (fun, less clear)
   Use it as the section title and the nav link (replacing "RPC race").
2. **A hook line a CEO reads in three seconds.**
   > Eight real Ethereum servers race every 60 seconds. Fastest answer wins. Pick a horse — play money, no sign-up.
   Then a small second line for the technical crowd: "Live latency from public RPC endpoints, measured the way I watch production."
3. **A three-step strip above the track:** ① Pick a horse → ② Stack your chips → ③ Watch it run. Clicking a step highlights that control.
4. **Move "Lock in picks" below the track** as the one big primary button ("Place bet · next race in 0:44"). Read order becomes: what it is → horses → bet.
5. **Make the idle board feel live.** A "Last race" strip under the title ("Tenderly won by 3 ms · paid 2/1"), plus a race-caller line while it runs ("MEV Blocker leads… Tenderly closing!"). The board currently looks like a static table between races.
6. **Bridge back to the pitch after each race.** One quiet line under the result: "Those milliseconds are fills for a trading desk. I watch them at 3 a.m. — want me on your pager?" with the Page Pete button. This turns the toy into the pitch instead of a detour from it.
7. **A "play money" chip** next to the bank ("100 play credits · refills daily"), which also advertises the daily refill.
8. **Later, maybe.**
   - Shareable result card ("I backed Flashbots at 40/1 and won").
   - Picking your horse's silks colour.
   - Skip leaderboards: they need server-side visitor data, which the site deliberately avoids.

## Plan

| Phase | Scope | Files | Size |
|---|---|---|---|
| 1. Say what it is | Title "Ethereum Server Derby", hook line + technical sub-line, nav link rename, rewrite the four info cards in plain English, "play money" chip by the bank | `public/index.html`, `public/js/race-view.js` (bank label), nav in all pages | Small; copy and CSS only |
| 2. Fix the read order | Three-step strip; move Lock in picks below the track as the primary "Place bet" button with countdown | `public/js/race-view.js`, `public/css/race.css`, tour specs that locate the button | Medium; layout plus tour updates |
| 3. Feel live | "Last race" result strip; race-caller line during the run (respect `prefers-reduced-motion`) | `race-game.js`, `race-view.js`, `race.css` | Medium |
| 4. Bridge to the pitch | Post-race line + Page Pete button | `race-view.js`, `race.css` | Small |

Each phase is one commit with `make check` and `make tour-gate`, and a screenshot on desktop and phone. Watch page weight: the home page budget is 90,112 B gzip, and JS has a 36,864 B budget.

**Success check:** re-show it to the same marketing friend after Phase 2. Within ten seconds, can they say "it's a horse race on Ethereum servers and I can bet play money"?
