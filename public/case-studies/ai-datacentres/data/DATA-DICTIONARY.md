# Capex map data dictionary (fixture)

Schema version: **1** (`schema` field in `capex-map.json`).

| Field | Description |
| --- | --- |
| `sites[]` | Datacentre campuses: `id`, `name`, `state`, `lat`, `lon`, `status`, `mw`, `capex_bn`, `financing`, `water_stress`, `power_risk`, `tickers[]`, `flagged`, `troubled` |
| `construction_spend[]` | Monthly US private datacentre construction spend: `month` (`YYYY-MM`), `usd_bn` |
| `ticker_power[]` | Hyperscaler MW exposure by ticker |
| `tickers_capex[]` | Public-reported capex quarters per ticker |
| `generators[]` | Nearby gas plants linked to campuses |
| `nuclear_deals[]` | Announced nuclear / SMR colocation deals |
| `context[]` | Narrative cards: `group` ∈ `money`, `grid`, `market` |
| `events[]`, `changes[]` | Stress headlines and row-level audit log |

Fixture rows use fictional names (`Sample Campus *`). Production builds replace this directory via the Python `capex` package.