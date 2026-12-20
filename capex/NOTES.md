# Capex pipeline notes

## Sources (retrieval 2026-12-16)

| Source | Licence | URL | Notes |
|--------|---------|-----|-------|
| Epoch AI Frontier Data Centers | CC-BY 4.0 | https://epoch.ai/data/data-centers | ZIP `data_centers.csv`, `data_center_timelines.csv` |
| EIA-860M | Public domain | https://www.eia.gov/electricity/data/eia860m/ | Newest `xlsx` link on index; Dec 2026 pre-release returns HTML — walker falls back to newest valid workbook or test fixture |
| Census C30 privsatime | Public domain | https://www.census.gov/construction/c30/xlsx/privsatime.xlsx | Sheet `Private SA`, row `Data center`, values in millions SAAR → ÷1000 for $bn |
| SEC XBRL | Public domain | https://data.sec.gov/api/xbrl/companyfacts/ | Skipped when `SEC_USER_AGENT` unset |
| WRI Aqueduct 4.0 | CC-BY 4.0 | — | Single download attempt; skipped → `water_stress` null |
| Geocoding | ODbL (OSM) | https://nominatim.openstreetmap.org/ | Campus centroid from Epoch `Address`; cached in `data/cache/geocode.json` |

## Epoch column mapping

| Epoch column | Contract field |
|--------------|----------------|
| Name | name |
| Owner | operator (strip `#confident`) |
| Users | tenants |
| Current power (MW) | mw_planned / mw_operating (IT) |
| Current total capital cost… | capex_usd_bn |
| Address | geocode → lat/lon; state from suffix |
| Selected Sources | extra entries in sources[] |
| data_center_timelines.csv | announced, first_power, status hints |

`mw_basis` = `it` for Epoch rows. Curated overrides may use `facility` where stated.

## EIA status mapping

Planned sheet `Status` code: `U`, `V`, `TS` → `construction`; other codes → `planned`. Operating nuclear → `tech: nuclear`, `status: operating`. Gas technologies aggregated to plant+tech; list trimmed to ≥100 MW for JSON size.

## Skipped / conditional steps

- **SEC:** skipped without `SEC_USER_AGENT`.
- **Aqueduct:** polygon join not bundled in v1; `water_stress` null unless `data/cache/water_stress.json` populated manually.
- **EIA:** if live download fails, December 2025 workbook fixture used for offline/tests.

## MW totals

National MW sums on the page use **IT MW** (`mw_basis=it`) only; facility-basis sites (e.g. Project Jupiter) are excluded from IT totals unless converted in copy (not done in v1 JSON).
## Build merge log (auto)
merge: us-tx-abilene-openai-stargate-abilene <- curated us-tx-abilene-stargate (OpenAI Stargate Abilene)
add curated: us-nm-dona-ana-jupiter (Project Jupiter)
merge: us-la-la-meta-hyperion <- curated us-la-richland-meta-hyperion (Meta Hyperion)
merge: us-oh-new-albany-meta-prometheus <- curated us-oh-new-albany-prometheus (Meta Prometheus)
merge: us-tn-memphis-colossus-2 <- curated us-tn-memphis-colossus-2 (Colossus 2)
merge: us-in-new-carlisle-anthropic-amazon-new-carlisle <- curated us-in-new-carlisle-rainier (Anthropic-Amazon New Carlisle)
merge: us-wi-mount-pleasant-microsoft-fairwater-wisconsin <- curated us-wi-mount-pleasant-fairwater (Microsoft Fairwater)
merge: us-nd-ellendale-coreweave-ellendale-nd <- curated us-nd-ellendale-coreweave (CoreWeave Ellendale ND)
merge: us-ny-barker-anthropic-lake-mariner <- curated us-ny-lake-mariner-terawulf (Anthropic Lake Mariner)
merge: us-tx-abilene-crusoe-abilene-expansion <- curated us-tx-abilene-crusoe-abilene-expansion (Crusoe Abilene Expansion)
merge: us-pa-lancaster-coreweave-lancaster-greenfield-site <- curated us-pa-lancaster-coreweave-lancaster-greenfield-site (CoreWeave Lancaster Greenfield site)
merge: us-tx-afton-coreweave-helios <- curated us-tx-helios-galaxy (Coreweave Helios)

