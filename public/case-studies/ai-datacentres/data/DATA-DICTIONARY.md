# Capex map data dictionary (schema v2)

Schema version **2**. JSON root: `content/capex/capex-map.json` (mirrored from `capex/site-data/` after build).

## Root payload

| Field | Type | Nullable | Description |
|-------|------|----------|-------------|
| schema | integer | no | Always `2` |
| generated_at | string (UTC ISO) | no | Build timestamp (`known_at` for the bundle) |
| as_of | string `YYYY-MM-DD` | no | Latest upstream vintage in the payload |
| sources | array | no | Provenance rows |
| sites | array | no | 41 US mega campuses |
| events | array | no | Curated map-level events |
| changes | array | no | Point-in-time field revisions vs prior published JSON |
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
| mw_planned | integer | MW | `announced` month | Epoch CC-BY 4.0, filings |
| mw_operating | integer | MW | `first_power` | Epoch timelines, filings |
| mw_basis | string | `it`, `facility`, null | — | Per-site documentation |
| capex_scope | string | `powered_shell`, `turnkey_facility`, `full_stack_it` | — | Inferred + curated |
| capex_usd_bn | number | USD billions | — | Epoch, press, filings |
| status | string | announced … cancelled | — | Epoch + flags |
| water_stress | string | `low` … `extremely_high`, null | — | WRI Aqueduct 4.0 CC-BY 4.0 |
| power | string[] | grid, gas_onsite, … | — | Permits, curated |
| financing | string[] | balance_sheet, … | — | Curated |
| flags | flag[] | dated events | — | Primary / press / social |
| sources | string[] | URLs or `epoch` | `first_seen` on add | — |
| first_seen | string | date first in JSON | — | Pipeline |

**IT MW totals** on the page sum `mw_basis=it` only. Four facility-basis campuses are reported separately in headline copy.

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

## quant_estate

Labelled `modelled`. Public list prices (AWS p5.48xlarge, Compute Savings Plans, Equinix NY4 GSA cabinet rates, CME EConnect, CTA SIP, Databento, S3 Standard) plus stated assumptions for pod shares, 70% research utilisation, burst hours, 12 billion production messages and an 18 TB L3 replay corpus. Chargeback rows sum to `totals.monthly_usd`. Illustrative Sharpe is a ranking weight, not a performance claim. Proprietary equity direct-feed licence fees are omitted.

## Licences

Public domain: Census C30, EIA-860M, SEC EDGAR. CC-BY 4.0: Epoch AI, WRI Aqueduct 4.0. No paywalled scrape, no MNPI.