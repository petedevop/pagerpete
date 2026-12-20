# Buyer leads pipeline

Outbound lead sources for Pager Pete's fund and quant ICP. Each source implements the same `BuyerLead` JSON shape (`leads/schema.py`).

## Sources

| Id | Endpoint | Why it matters |
|---|---|---|
| `sec_ia_firm_feed` | `reports.adviserinfo.sec.gov/.../IA_FIRM_SEC_Feed_{date}.xml.gz` | Daily SEC compilation of registered and exempt investment advisers with AUM, staff and private-fund flags — a precise list of hedge, credit and quant desks that consume alternative data. |

## Commands

```sh
make leads-install
make leads-check
make leads-fetch-sample   # live dry-run (5 rows)
python -m leads fetch sec_ia_firm_feed --dry-run --limit 20 --states NY,CT,CA
```

HTTP pacing and User-Agent follow SEC fair-access guidance (`PagerPete-LeadResearch/1.0`).