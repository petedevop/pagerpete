# Capex pipeline notes

## Sources (retrieval 2026-12-22; SEC 2026-12-19)

| Source | Licence | URL | Notes |
|--------|---------|-----|-------|
| Epoch AI Frontier Data Centers | CC-BY 4.0 | https://epoch.ai/data/data-centers | ZIP `data_centers.csv`, `data_center_timelines.csv` |
| EIA-860M | Public domain | https://www.eia.gov/electricity/data/eia860m/ | Newest `xlsx` link on index; Dec 2026 pre-release returns HTML — walker falls back to newest valid workbook or test fixture |
| Census C30 privsatime | Public domain | https://www.census.gov/construction/c30/xlsx/privsatime.xlsx | Sheet `Private SA`, row `Data center`, values in millions SAAR → ÷1000 for $bn. Month labels carry a trailing `p` or `r`; a missing month stops the build |
| SEC XBRL | Public domain | https://data.sec.gov/api/xbrl/companyfacts/ | Skipped when `SEC_USER_AGENT` unset |
| WRI Aqueduct 4.0 | CC-BY 4.0 | — | Single download attempt; skipped → `water_stress` null |
| Geocoding | ODbL (OSM) | https://nominatim.openstreetmap.org/ | Campus centroid from Epoch `Address`; cached in `data/cache/geocode.json` |

## Epoch column mapping

| Epoch column | Contract field |
|--------------|----------------|
| Name | name |
| Owner | operator (strip `#confident`) |
| Users | tenants |
| Current power (MW) | fallback for mw_operating |
| Current total capital cost… | capex_usd_bn (cost to date, null while nothing is live) |
| Address | geocode → lat/lon and state; `geocode_overrides.yaml` by name where the address is vague. A campus that cannot be placed stops the build |
| Selected Sources | extra entries in sources[] |
| data_center_timelines.csv | announced, first_power, status; mw_operating (latest dated row); mw_planned (highest IT MW in the timeline, forecasts included) |

`mw_basis` = `it` for Epoch rows. Curated files add flags, financing and tickers only; Epoch owns place, power, cost and status.

## EIA status mapping

Planned sheet `Status` code: `U`, `V`, `TS` → `construction`; other codes → `planned`. Operating nuclear → `tech: nuclear`, `status: operating`. Gas technologies aggregated to plant+tech; list trimmed to ≥100 MW for JSON size.

## Crawl and evidence

`python -m capex fetch --only pages` crawls the documents Epoch cites for each US campus (`capex/fetch/pages.py`). robots.txt first, one request at a time per host, two seconds apart or the host's own crawl delay, conditional requests on later runs. Raw files stay in git-ignored `data/raw/pages/<date>/`. `build` parses them again each time.

- Social posts, paywalls, archive mirrors and file viewers are listed, not fetched. `www.sec.gov` wants a contact address in the user agent, so this crawler leaves it alone.
- A power figure within 10% of ours, near the campus name, is only a proposal. Read the passage, then add a verdict to `curated/evidence_review.yaml`. The page build stops while one is unreviewed.
- Not done yet: pages that need JavaScript, OCR for scanned PDFs.

## Skipped / conditional steps

- **SEC:** skipped without `SEC_USER_AGENT`.
- **Aqueduct:** polygon join not bundled in v1; `water_stress` null unless `data/cache/water_stress.json` populated manually.
- **EIA:** if live download fails, December 2025 workbook fixture used for offline/tests.

## MW totals

National MW sums on the page use **IT MW** (`mw_basis=it`).
## Build merge log (auto)
merge: us-tx-abilene-openai-stargate-abilene <- curated us-tx-abilene-stargate (OpenAI Stargate Abilene)
merge: us-nm-nm-openai-stargate-new-mexico <- curated us-nm-dona-ana-jupiter (Project Jupiter)
merge: us-la-la-meta-hyperion <- curated us-la-richland-meta-hyperion (Meta Hyperion)
merge: us-oh-new-albany-meta-prometheus <- curated us-oh-new-albany-prometheus (Meta Prometheus)
merge: us-tn-memphis-colossus-2 <- curated us-tn-memphis-colossus-2 (Colossus 2)
merge: us-in-new-carlisle-anthropic-amazon-new-carlisle <- curated us-in-new-carlisle-rainier (Anthropic-Amazon New Carlisle)
merge: us-wi-mount-pleasant-microsoft-fairwater-wisconsin <- curated us-wi-mount-pleasant-fairwater (Microsoft Fairwater Wisconsin)
merge: us-nd-ellendale-coreweave-ellendale-nd <- curated us-nd-ellendale-coreweave (CoreWeave Ellendale ND)
merge: us-ny-barker-anthropic-lake-mariner <- curated us-ny-lake-mariner-terawulf (Anthropic Lake Mariner)
merge: us-tx-abilene-crusoe-abilene-expansion <- curated us-tx-abilene-crusoe-abilene-expansion (Crusoe Abilene Expansion)
merge: us-pa-lancaster-coreweave-lancaster-greenfield-site <- curated us-pa-lancaster-coreweave-lancaster-greenfield-site (CoreWeave Lancaster Greenfield site)
merge: us-tx-afton-coreweave-helios <- curated us-tx-helios-galaxy (Coreweave Helios)

