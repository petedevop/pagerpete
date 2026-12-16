from __future__ import annotations

import csv
import statistics
from pathlib import Path


def write_csv(path: Path, sites: list[dict], as_of: str) -> None:
    header = (
        "# as_of={as_of}; Epoch AI data-centers CC-BY 4.0 https://epoch.ai/data/data-centers\n"
    )
    fields = [
        "id",
        "name",
        "state",
        "lat",
        "lon",
        "operator",
        "tenants",
        "tickers",
        "status",
        "mw_planned",
        "mw_operating",
        "mw_basis",
        "capex_usd_bn",
        "first_power",
        "announced",
        "power",
        "water_stress",
        "financing",
        "flag_count",
        "latest_flag_date",
        "first_source_url",
        "first_seen",
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        f.write(header.format(as_of=as_of))
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for s in sites:
            flags = s.get("flags") or []
            latest = max((fl.get("date") or "") for fl in flags) if flags else ""
            srcs = s.get("sources") or []
            first_url = next((u for u in srcs if u.startswith("http")), srcs[0] if srcs else "")
            w.writerow(
                {
                    "id": s["id"],
                    "name": s["name"],
                    "state": s["state"],
                    "lat": s["lat"],
                    "lon": s["lon"],
                    "operator": s.get("operator"),
                    "tenants": ";".join(s.get("tenants") or []),
                    "tickers": ";".join(s.get("tickers") or []),
                    "status": s["status"],
                    "mw_planned": s.get("mw_planned"),
                    "mw_operating": s.get("mw_operating"),
                    "mw_basis": s.get("mw_basis"),
                    "capex_usd_bn": s.get("capex_usd_bn"),
                    "first_power": s.get("first_power"),
                    "announced": s.get("announced"),
                    "power": ";".join(s.get("power") or []),
                    "water_stress": s.get("water_stress"),
                    "financing": ";".join(s.get("financing") or []),
                    "flag_count": len(flags),
                    "latest_flag_date": latest,
                    "first_source_url": first_url,
                    "first_seen": s.get("first_seen"),
                }
            )


def write_dictionary(path: Path) -> None:
    path.write_text(
        """# Capex map data dictionary (schema v1)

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
""",
        encoding="utf-8",
    )


def write_summary(
    path: Path,
    payload: dict,
) -> None:
    sites = payload["sites"]
    gens = payload.get("generators") or []
    tp = payload.get("ticker_power") or []
    spend = payload.get("construction_spend") or []
    yoy: float | None = None

    by_status: dict[str, int] = {}
    for s in sites:
        by_status[s["status"]] = by_status.get(s["status"], 0) + 1

    def sum_mw(key: str, basis: str = "it") -> float:
        total = 0.0
        for s in sites:
            if s.get("mw_basis") != basis:
                continue
            v = s.get(key)
            if v:
                total += float(v)
        return total

    capex_total = sum(float(s["capex_usd_bn"]) for s in sites if s.get("capex_usd_bn"))

    top10 = sorted(
        [s for s in sites if s.get("capex_usd_bn")],
        key=lambda s: s["capex_usd_bn"],
        reverse=True,
    )[:10]

    state_capex: dict[str, float] = {}
    for s in sites:
        if s.get("capex_usd_bn"):
            state_capex[s["state"]] = state_capex.get(s["state"], 0) + float(s["capex_usd_bn"])
    top_states = sorted(state_capex.items(), key=lambda x: x[1], reverse=True)[:5]

    troubled = [s for s in sites if any(
        fl.get("kind") in ("pause", "force_majeure", "cancel") for fl in (s.get("flags") or [])
    )]
    troubled_capex = sum(float(s["capex_usd_bn"] or 0) for s in troubled)
    troubled_mw = sum(float(s["mw_planned"] or 0) for s in troubled)

    gas_near = sum(g["mw"] for g in gens if g.get("tech", "").startswith("gas") and g.get("near_site"))

    lines = [
        "# Capex map build summary",
        "",
        f"Generated: {payload.get('generated_at')}",
        f"as_of: {payload.get('as_of')}",
        f"Sites: {len(sites)} ({by_status})",
        "",
        "## Totals (IT MW basis where mw_basis=it)",
        f"- MW planned (it): {sum_mw('mw_planned'):,.0f}",
        f"- MW operating (it): {sum_mw('mw_operating'):,.0f}",
        f"- $bn announced (sites with capex): {capex_total:,.1f}",
        "",
        "## Top 10 by $bn",
    ]
    for s in top10:
        lines.append(f"- {s['name']} ({s['state']}): ${s['capex_usd_bn']}bn — {s['id']}")

    lines += ["", "## Top 5 states by $bn"]
    for st, val in top_states:
        lines.append(f"- {st}: ${val:,.1f}bn")

    lines += ["", "## Ticker exposure (sites)"]
    ticker_stats: dict[str, dict] = {}
    for s in sites:
        for t in s.get("tickers") or []:
            ts = ticker_stats.setdefault(t, {"sites": 0, "mw_a": 0.0, "mw_o": 0.0})
            ts["sites"] += 1
            ts["mw_a"] += float(s.get("mw_planned") or 0)
            ts["mw_o"] += float(s.get("mw_operating") or 0)
    for t, ts in sorted(ticker_stats.items()):
        pct = 100.0 * ts["mw_o"] / ts["mw_a"] if ts["mw_a"] else 0
        lines.append(
            f"- {t}: {ts['sites']} sites, {ts['mw_a']:,.0f} MW ann, "
            f"{ts['mw_o']:,.0f} MW op ({pct:.0f}% op)"
        )

    lines += [
        "",
        "## Troubled sites (pause / force_majeure / cancel flags)",
        f"- Count: {len(troubled)}; ${troubled_capex:,.1f}bn; {troubled_mw:,.0f} MW planned",
        f"- Planned/UC gas MW within 50 km of a site: {gas_near:,.0f}",
        "",
    ]

    if spend:
        latest = spend[-1]
        prev_year = next((r for r in spend if r["month"] == f"{int(latest['month'][:4])-1}-{latest['month'][5:7]}"), None)
        if prev_year and prev_year["usd_bn"]:
            yoy = 100.0 * (latest["usd_bn"] - prev_year["usd_bn"]) / prev_year["usd_bn"]
        lines += [
            "## Census data-center construction (SAAR)",
            f"- Latest month {latest['month']}: ${latest['usd_bn']}bn",
        ]
        if yoy is not None:
            lines.append(f"- YoY change: {yoy:+.1f}%")

    flagged_since_oct = [
        s
        for s in troubled
        if any(
            (fl.get("date") or "") >= "2026-10-01"
            for fl in (s.get("flags") or [])
            if fl.get("kind") in ("pause", "force_majeure", "cancel")
        )
    ]
    flagged_bn = sum(float(s.get("capex_usd_bn") or 0) for s in flagged_since_oct)
    lines += [
        "",
        "## Findings (descriptive)",
        f"- H1 dispersion: Census YoY {yoy if spend and yoy is not None else 'n/a'}% vs "
        f"{len(flagged_since_oct)} sites flagged since 2026-10-01 (${flagged_bn:.1f}bn); "
        "method: compare latest privsatime YoY to flagged-site capex sum; caveat: mixed MW/$ units.",
    ]

    gas_sites = [s for s in sites if "gas_onsite" in (s.get("power") or []) or "fuel_cell" in (s.get("power") or [])]
    grid_only = [s for s in sites if not gas_sites or s not in gas_sites]
    def op_pct(group):
        ann = sum(float(s.get("mw_planned") or 0) for s in group)
        op = sum(float(s.get("mw_operating") or 0) for s in group)
        return 100.0 * op / ann if ann else 0
    lines.append(
        f"- H4 power: {op_pct(gas_sites):.0f}% of announced MW operating at gas/fuel_cell sites vs "
        f"{op_pct(grid_only):.0f}% grid-only; method: mw_operating/mw_planned by power tag; caveat: IT MW."
    )

    by_role: dict[str, list[float]] = {}
    for row in tp:
        if row.get("secured_mw") and row.get("live_mw"):
            ratio = float(row["live_mw"]) / float(row["secured_mw"])
            by_role.setdefault(row.get("role") or "other", []).append(ratio)
    medians = {k: statistics.median(v) for k, v in by_role.items() if v}
    lines.append(
        f"- H6 miner-hosts: live/secured median by role {medians}; "
        "method: ticker_power table; caveat: company-reported definitions differ."
    )

    ratios = []
    for s in sites:
        if s.get("capex_usd_bn") and s.get("mw_planned"):
            ratios.append((s["capex_usd_bn"] / s["mw_planned"], s))
    if ratios:
        vals = [r[0] for r in ratios]
        lines.append(
            f"- $/MW: median ${statistics.median(vals):.2f}m/MW, "
            f"range ${min(vals):.2f}–${max(vals):.2f}m/MW (mw_basis={sites[0].get('mw_basis')}); "
            f"high: {', '.join(x[1]['id'] for x in sorted(ratios, key=lambda t: t[0], reverse=True)[:3])}; "
            f"low: {', '.join(x[1]['id'] for x in sorted(ratios, key=lambda t: t[0])[:3])}."
        )

    listed_gas = sum(
        g["mw"]
        for g in gens
        if g.get("tech", "").startswith("gas") and g.get("tickers")
    )
    total_gas = sum(g["mw"] for g in gens if g.get("tech", "").startswith("gas"))
    share = 100.0 * listed_gas / total_gas if total_gas else 0
    lines.append(
        f"- Gas next door: {total_gas:,.0f} MW planned/UC gas in file within 50 km tagging; "
        f"{share:.0f}% MW with a listed utility owner ticker; method: EIA-860M + tickers.yaml."
    )

    lines.append(f"\n## Changes since last commit: {len(payload.get('changes') or [])} entries")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")