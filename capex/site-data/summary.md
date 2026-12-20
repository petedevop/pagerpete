# Capex map build summary

Generated: 2026-12-20T16:22:39Z
as_of: 2026-12-16
Sites: 43 ({'construction': 15, 'operating': 23, 'paused': 4, 'announced': 1})

## Totals (IT MW basis where mw_basis=it)
- MW planned (it): 10,545
- MW operating (it): 8,695
- $bn announced (sites with capex): 468.7

## Top 10 by $bn
- Colossus 2 (TN): $47.2bn — us-tn-memphis-colossus-2
- Meta Hyperion (LA): $42.31bn — us-la-richland-meta-hyperion
- OpenAI Stargate Abilene (TX): $40bn — us-tx-abilene-stargate
- Anthropic-Amazon New Carlisle (IN): $39.28bn — us-in-new-carlisle-rainier
- Microsoft Fairwater Atlanta (GA): $24.09bn — us-ga-fayetteville-microsoft-fairwater-atlanta
- Project Jupiter (NM): $18bn — us-nm-dona-ana-jupiter
- QTS Cedar Rapids (IA): $16.97bn — us-ia-fairfax-qts-cedar-rapids
- Microsoft Fairwater (WI): $13.98bn — us-wi-mount-pleasant-fairwater
- Google Pryor (North) (OK): $13.94bn — us-ok-pryor-google-pryor-north
- Colossus 1 (TN): $12.88bn — us-tn-memphis-colossus-1

## Top 5 states by $bn
- TX: $87.1bn
- TN: $60.1bn
- IN: $45.8bn
- LA: $42.3bn
- OH: $41.9bn

## Ticker exposure (sites)
- AMZN: 2 sites, 1,145 MW ann, 1,145 MW op (100% op)
- CRWV: 5 sites, 801 MW ann, 527 MW op (66% op)
- GOOGL: 13 sites, 2,485 MW ann, 1,524 MW op (61% op)
- META: 8 sites, 4,293 MW ann, 2,093 MW op (49% op)
- MSFT: 5 sites, 2,421 MW ann, 1,052 MW op (43% op)
- ORCL: 2 sites, 3,274 MW ann, 824 MW op (25% op)
- WULF: 1 sites, 210 MW ann, 0 MW op (0% op)

## Troubled sites (pause / force_majeure / cancel flags)
- Count: 1; $18.0bn; 2,450 MW planned
- Planned/UC gas MW within 50 km of a site: 9,531

## Census data-center construction (SAAR)
- Latest month 2026-10: $105.19bn
- YoY change: +93.9%

## Findings (descriptive)
- H1 dispersion: Census YoY 93.86288241798746% vs 0 sites flagged since 2026-10-01 ($0.0bn); method: compare latest privsatime YoY to flagged-site capex sum; caveat: mixed MW/$ units.
- H4 power: 46% of announced MW operating at gas/fuel_cell sites vs 58% grid-only; method: mw_operating/mw_planned by power tag; caveat: IT MW.
- H6 miner-hosts: live/secured median by role {}; method: ticker_power table; caveat: company-reported definitions differ.
- $/MW: median $0.04m/MW, range $0.01–$0.07m/MW (mw_basis=it); high: us-pa-lancaster-coreweave-lancaster-greenfield-site, us-tx-abilene-stargate, us-ga-atlanta-xai-qts-atlanta; low: us-nm-dona-ana-jupiter, us-nd-ellendale-coreweave, us-wi-mount-pleasant-fairwater.
- Gas next door: 49,721 MW planned/UC gas in file within 50 km tagging; 24% MW with a listed utility owner ticker; method: EIA-860M + tickers.yaml.

## Changes since last commit: 30 entries
