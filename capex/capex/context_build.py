from __future__ import annotations

from capex.eia_parse import CONSTRUCTION_STATUS, PLANNED_STATUS


def _eia_gas_nuclear_gw(generators: list[dict], *, near_only: bool = True) -> dict[str, float]:
    gas_uc = 0.0
    gas_planned = 0.0
    nuc_uc = 0.0
    nuc_planned = 0.0
    for g in generators:
        if near_only and not g.get("near_site"):
            continue
        tech = str(g.get("tech") or "")
        st = g.get("status")
        mw = float(g.get("mw") or 0)
        if tech.startswith("gas"):
            if st == "construction":
                gas_uc += mw
            elif st == "planned":
                gas_planned += mw
        elif tech == "nuclear":
            if st == "operating":
                continue
            if st == "construction":
                nuc_uc += mw
            else:
                nuc_planned += mw
    return {
        "gas_construction_gw": round(gas_uc / 1000, 2),
        "gas_planned_gw": round(gas_planned / 1000, 2),
        "nuclear_uc_gw": round((nuc_uc + nuc_planned) / 1000, 2),
    }


def merge_context(
    yaml_cards: list[dict],
    *,
    construction_spend: list[dict],
    generators: list[dict],
    eia_retrieved: str,
) -> list[dict]:
    """Drop stub cards; enrich Census and EIA rows from the built tables."""
    drop_ids = {
        "census-dc-spend-sep26",
        "oracle-jupiter-notice",
        "eia-generators",
    }
    cards = [c for c in yaml_cards if c.get("id") not in drop_ids]

    spend = construction_spend or []
    if spend:
        latest = spend[-1]
        prev_m = spend[-2] if len(spend) >= 2 else None
        yoy_key = f"{int(latest['month'][:4]) - 1}-{latest['month'][5:7]}"
        prev_y = next((r for r in spend if r["month"] == yoy_key), None)
        mom_pct = None
        if prev_m and prev_m["usd_bn"]:
            mom_pct = round(100 * (latest["usd_bn"] - prev_m["usd_bn"]) / prev_m["usd_bn"], 1)
        yoy_pct = None
        if prev_y and prev_y["usd_bn"]:
            yoy_pct = round(100 * (latest["usd_bn"] - prev_y["usd_bn"]) / prev_y["usd_bn"], 1)
        for c in cards:
            if c.get("id") == "census-dc-spend-oct26":
                parts = []
                if mom_pct is not None:
                    parts.append(f"MoM {mom_pct:+.1f}%")
                if yoy_pct is not None:
                    parts.append(f"YoY {yoy_pct:+.1f}%")
                c["body"] = "; ".join(parts) if parts else None
                c["value"] = latest["usd_bn"]
                c["date"] = f"{latest['month']}-01"

    if generators:
        eia = _eia_gas_nuclear_gw(generators)
        uc = ",".join(sorted(CONSTRUCTION_STATUS))
        pl = ",".join(sorted(PLANNED_STATUS))
        status_note = f"EIA status UC: {uc}; planned: {pl}"
        cards.append(
            {
                "id": "eia-near-gas-nuclear",
                "group": "grid",
                "label": "Gas & nuclear GW within 50 km of mapped campuses (EIA-860M)",
                "value": eia["gas_construction_gw"] + eia["nuclear_uc_gw"],
                "unit": "GW",
                "date": eia_retrieved,
                "url": "https://www.eia.gov/electricity/data/eia860m/",
                "confidence": "primary",
                "body": (
                    f"Gas under construction {eia['gas_construction_gw']} GW; gas planned "
                    f"{eia['gas_planned_gw']} GW; nuclear planned/UC {eia['nuclear_uc_gw']} GW. "
                    f"{status_note}."
                ),
            }
        )

    return cards