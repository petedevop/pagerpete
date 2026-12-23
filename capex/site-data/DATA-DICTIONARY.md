# Capex map data dictionary (schema v2)

Schema version **2**. JSON root: `content/capex/capex-map.json` (mirrored from `capex/site-data/` after build).

## Root payload

| Field | Type | Nullable | Description |
|-------|------|----------|-------------|
| schema | integer | no | Always `2` |
| generated_at | string (UTC ISO) | no | Build timestamp (`known_at` for the bundle) |
| as_of | string `YYYY-MM-DD` | no | Latest upstream vintage in the payload |
| sources | array | no | Provenance rows |
| sites | array | no | US AI data centre campuses tracked by Epoch AI |
| events | array | no | Curated map-level events |
| changes | array | no | Every field change between published runs, newest first |
| generators | array | no | EIA-860M gas/nuclear near sites |
| nuclear_deals | array | no | Curated nuclear PPAs |
| ticker_power | array | no | Issuer disclosed MW |
| context | array | no | Headline context cards |
| construction_spend | array | no | Census C30 data-centre SAAR series |
| capex | array | no | SEC quarterly cash CapEx |
| quant_estate | object | no | Modelled eight-pod systematic desk overlay |

## Site

| Field | Type | Unit / enum | Bitemporal | Source licence |
|-------|------|-------------|------------|----------------|
| id | string | slug `us-<st>-<place>-<name>` | — | Pipeline |
| mw_planned | integer | MW at full build-out, forecast | `announced` month | Epoch CC-BY 4.0 |
| mw_operating | integer, null | MW live today | `first_power` | Epoch timelines |
| mw_basis | string | `it`, `facility`, null | — | Per-site documentation |
| capex_scope | string | `powered_shell`, `turnkey_facility`, `full_stack_it` | — | Inferred + curated |
| capex_usd_bn | number, null | USD billions spent to date, modelled by Epoch, chips included | — | Epoch CC-BY 4.0 |
| status | string | announced … cancelled | — | Epoch + flags |
| water_stress | string | `low` … `extremely_high`, null | — | WRI Aqueduct 4.0 CC-BY 4.0 |
| power | string[] | grid, gas_onsite, … | — | Permits, curated |
| financing | string[] | balance_sheet, … | — | Curated |
| flags | flag[] | dated events | — | Primary / press / social |
| sources | string[] | URLs or `epoch` | `first_seen` on add | — |
| first_seen | string | date first in JSON | — | Pipeline |

**IT MW totals** on the page sum `mw_basis=it` only. Null in `mw_operating` or `capex_usd_bn` means nothing is live yet.

## changes[]

| Field | Type | Description |
|-------|------|-------------|
| site | string | Site id |
| field | string | `status`, `mw_planned`, `water_stress`, … |
| prev | any | Value in prior published run |
| next | any | Value in this run |
| as_of_date | string | Business `as_of` for the revision |
| known_at | string | UTC when the build recorded the change |
| source_url | string, null | Primary URL for the site row |

Legacy `from` / `to` duplicate `prev` / `next` for older consumers.

## capex[] (SEC)

| Field | Type | Description |
|-------|------|-------------|
| ticker | string | US symbol |
| period_end | string | Fiscal quarter end |
| filed | string | SEC filing date |
| known_at | string | UTC; filing date midnight Z |
| usd_bn | number | Discrete quarter cash CapEx |

## generators[] (EIA-860M)

| Field | Type | Description |
|-------|------|-------------|
| plant_id | string | EIA plant code |
| eia_status | string | Raw EIA status (`V`, `TS`, `U`, `P`, `L`, `T`, …) |
| tech | string | `gas_ct`, `gas_cc`, `nuclear`, … |
| mw | integer | Nameplate MW (aggregated ≥100 MW gas in JSON) |
| near_site | string, null | Mapped campus id within 50 km |

## ticker_power

| Field | Type | Description |
|-------|------|-------------|
| secured_mw | integer, null | Issuer-defined secured capacity |
| contracted_mw | integer, null | Contracted pipeline MW |
| live_mw | integer, null | Energised MW |
| as_of | string | Filing or release date |
| url | string | SEC or IR source |
| confidence | string | `primary`, `press`, `social` |

Null means not disclosed in the cited source — not zero.

## pipeline.json

A separate file, written by the same run as the map.

| Field | Description |
|-------|-------------|
| feeds | Per feed: format, bytes, SHA-256, rows in, rows out, and rows dropped by reason |
| crawl | Cited documents by outcome, plus words read and figures found |
| clean, match | Blank owners and addresses, how campuses were placed, joins made |
| evidence | How many campuses a cited document names, and how many power figures were proposed, accepted and rejected |
| campuses | The same per campus. `best` is `address` (names the street) or `named` (names the town and a company) |
| texas | The Texas crawl in numbers: projects searched, filings kept, cost and floor area, occupants found |
| trace | One campus as collected, as filed and as delivered |
| checks | Rules run over the finished rows, and how many rows each covered |
| pages | Crawl log: URL, outcome, status, bytes, SHA-256 (first 16 characters), date and figures. Social posts by host only |

`figures` are values found in the text (`mw`, `usd_m`, `sqft`). They are not claims about a campus until matched and reviewed.

## tables/ (the data room)

Eight tables, each as CSV and Parquet. `tables/datapackage.json` is a [Frictionless](https://datapackage.org/) data package: it describes every column, gives a SHA-256 for each CSV, and carries `source_register`, the sources used and turned down.

| Table | One row per | Point in time |
|-------|-------------|---------------|
| campuses | campus | as of the run |
| texas_filings | data centre filing with Texas | `registered` |
| texas_exemptions | registered data centre | `effective` |
| generators | proposed US generator | as of the EIA month |
| company_facts | figure, period and revision | `known_on`, `revision` |
| construction_spend | month | as of the run |
| documents | cited document | `fetched_at` |
| changes | changed campus field | `as_of_date`, `known_at` |

In `texas_filings`, `usd` is the cost as filed. Rows with a `cost_problem` are kept but left out of totals. `company_facts.measure` groups XBRL tags that companies define differently, purchase commitments above all, so compare a company with itself before comparing it with another.

## quant_estate

Labelled `modelled`. Public list prices (AWS p5.48xlarge, Compute Savings Plans, Equinix NY4 GSA cabinet rates, CME EConnect, CTA SIP, Databento, S3 Standard) plus stated assumptions for pod shares, 70% research utilisation, burst hours, 12 billion production messages and an 18 TB L3 replay corpus. Chargeback rows sum to `totals.monthly_usd`. Illustrative Sharpe is a ranking weight, not a performance claim. Proprietary equity direct-feed licence fees are omitted.

## Licences

Public domain: Census C30, EIA-860M, SEC EDGAR. CC-BY 4.0: Epoch AI, WRI Aqueduct 4.0. No paywalled scrape, no MNPI.