# Capex map build summary

Generated: 2026-12-31T05:35:32Z
as_of: 2026-12-31
Sites: 80 ({'operating': 67, 'construction': 13})

## Totals (IT MW basis where mw_basis=it)
- MW planned (it): 35,597
- MW operating (it): 14,774
- $bn announced (sites with capex): 559.7

## Top 10 by $bn
- Colossus 2 (TN): $47.2bn — us-tn-memphis-colossus-2
- Anthropic-Amazon New Carlisle (IN): $39.28bn — us-in-new-carlisle-rainier
- Meta Prometheus (OH): $31.56bn — us-oh-new-albany-prometheus
- OpenAI Stargate Abilene (TX): $31.21bn — us-tx-abilene-stargate
- Microsoft Fairwater Atlanta (GA): $24.09bn — us-ga-fayetteville-microsoft-fairwater-atlanta
- QTS Cedar Rapids (IA): $16.97bn — us-ia-fairfax-qts-cedar-rapids
- Microsoft Fairwater Wisconsin (WI): $13.98bn — us-wi-mount-pleasant-fairwater
- Google Pryor (North) (OK): $13.94bn — us-ok-pryor-google-pryor-north
- Colossus 1 (TN): $12.88bn — us-tn-memphis-colossus-1
- Google New Albany (OH): $12.61bn — us-oh-new-albany-google-new-albany

## Top 5 states by $bn
- TX: $81.2bn
- OH: $68.9bn
- TN: $63.4bn
- IN: $52.6bn
- VA: $39.6bn

## Ticker exposure (sites)
- AMZN: 5 sites, 3,955 MW ann, 1,870 MW op (47% op)
- CIFR: 1 sites, 207 MW ann, 168 MW op (81% op)
- CRWV: 8 sites, 1,661 MW ann, 727 MW op (44% op)
- GOOGL: 19 sites, 6,141 MW ann, 3,486 MW op (57% op)
- META: 18 sites, 7,568 MW ann, 3,348 MW op (44% op)
- MSFT: 8 sites, 4,219 MW ann, 1,569 MW op (37% op)
- NBIS: 1 sites, 50 MW ann, 50 MW op (100% op)
- ORCL: 5 sites, 5,864 MW ann, 824 MW op (14% op)
- SPCX: 4 sites, 2,708 MW ann, 1,603 MW op (59% op)
- WULF: 1 sites, 378 MW ann, 210 MW op (56% op)

## Troubled sites (pause / force_majeure / cancel flags)
- Count: 1; $0.0bn; 1,750 MW planned
- Planned/UC gas MW within 50 km of a site: 28,026

## Census data-center construction (SAAR)
- Latest month 2026-10: $105.19bn
- YoY change: +93.9%

## Findings (descriptive)
- H1 dispersion: Census YoY 93.86288241798746% vs 0 sites flagged since 2026-10-01 ($0.0bn); method: compare latest privsatime YoY to flagged-site capex sum; caveat: mixed MW/$ units.
- H4 power: 48% of announced MW operating at gas/fuel_cell sites vs 41% grid-only; method: mw_operating/mw_planned by power tag; caveat: IT MW.
- H6 miner-hosts: live/secured median by role {}; method: ticker_power table; caveat: company-reported definitions differ.
- $/MW: median $0.04m/MW, range $0.01–$0.04m/MW (mw_basis=it); high: us-ga-atlanta-xai-qts-atlanta, us-ny-barker-core42-lake-mariner, us-tn-gallatin-meta-gallatin; low: us-wi-mount-pleasant-fairwater, us-in-fort-wayne-google-fort-wayne, us-nd-ellendale-coreweave.
- Gas next door: 46,624 MW planned/UC gas in file within 50 km tagging; 22% MW with a listed utility owner ticker; method: EIA-860M + tickers.yaml.

## Changes since last commit: 129 entries
