# Capex map data dictionary (schema v1)

| Field | Meaning | Unit / values | Source |
|-------|---------|---------------|--------|
| id | Stable site slug | `us-<st>-<place>-<name>` | Pipeline |
| mw_planned | Announced or estimated capacity | MW (IT or facility; see mw_basis) | Epoch AI, company filings |
| mw_operating | Capacity treated as live | MW | Epoch timelines, company filings |
| mw_basis | Capacity type | `it`, `facility`, or null | Documented per site |
| capex_usd_bn | Announced investment | USD billions | Epoch cost model, press/filings |
| status | Build stage | announced, permitted, construction, operating, paused, cancelled | Epoch + curated events |
| power | On-site sources | grid, gas_onsite, nuclear_ppa, … | Permits, Epoch, curated |
| financing | Funding mix | balance_sheet, project_debt, … | Press, filings (curated) |
| water_stress | WRI Aqueduct baseline | low … extremely_high or null | WRI Aqueduct 4.0 (when joined) |
| flags | Dated trouble/financing events | see schema | Primary, press, or social (unverified) |
| sources | Provenance | source id or URL | — |

Known gaps: SEC capex omitted when `SEC_USER_AGENT` unset; water stress null when Aqueduct shapefile not cached; EIA gas list trimmed to ≥100 MW plants for JSON size.
