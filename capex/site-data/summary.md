# Capex map build summary

Generated: 2026-12-17T03:34:04Z
as_of: 2026-12-14
Sites: 41 ({'construction': 17, 'operating': 19, 'paused': 4, 'announced': 1})

## Totals (IT MW basis where mw_basis=it)
- MW planned (it): 9,188
- MW operating (it): 5,764
- $bn announced (sites with capex): 328.2

## Top 10 by $bn
- Colossus 2 (TN): $47.2bn — us-tn-memphis-colossus-2
- OpenAI Stargate Abilene (TX): $40bn — us-tx-abilene-stargate
- Microsoft Fairwater Atlanta (GA): $24.09bn — us-ga-fayetteville-microsoft-fairwater-atlanta
- Project Jupiter (NM): $18bn — us-nm-dona-ana-jupiter
- Microsoft Fairwater (WI): $13.98bn — us-wi-mount-pleasant-fairwater
- Google Pryor (North) (OK): $13.94bn — us-ok-pryor-google-pryor-north
- Colossus 1 (TN): $12.88bn — us-tn-memphis-colossus-1
- Google New Albany (OH): $12.61bn — us-oh-new-albany-google-new-albany
- Meta Prometheus (OH): $12.6bn — us-oh-new-albany-prometheus
- Google Columbus (OH): $11.48bn — us-oh-columbus-google-columbus

## Top 5 states by $bn
- TX: $69.4bn
- TN: $60.1bn
- OH: $41.9bn
- GA: $24.8bn
- NM: $22.5bn

## Ticker exposure (sites)
- AMZN: 2 sites, 1,145 MW ann, 108 MW op (9% op)
- CRWV: 5 sites, 709 MW ann, 395 MW op (56% op)
- GOOGL: 12 sites, 2,340 MW ann, 1,379 MW op (59% op)
- META: 7 sites, 3,509 MW ann, 476 MW op (14% op)
- MSFT: 5 sites, 2,085 MW ann, 1,052 MW op (50% op)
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
- H4 power: 46% of announced MW operating at gas/fuel_cell sites vs 38% grid-only; method: mw_operating/mw_planned by power tag; caveat: IT MW.
- H6 miner-hosts: live/secured median by role {}; method: ticker_power table; caveat: company-reported definitions differ.
- $/MW: median $0.04m/MW, range $0.01–$0.05m/MW (mw_basis=it); high: us-tx-abilene-stargate, us-ga-atlanta-xai-qts-atlanta, us-ny-barker-core42-lake-mariner; low: us-nm-dona-ana-jupiter, us-nd-ellendale-coreweave, us-wi-mount-pleasant-fairwater.
- Gas next door: 49,721 MW planned/UC gas in file within 50 km tagging; 24% MW with a listed utility owner ticker; method: EIA-860M + tickers.yaml.

## Changes since last commit: 0 entries
