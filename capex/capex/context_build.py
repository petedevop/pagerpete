from __future__ import annotations

import csv
from pathlib import Path


def epoch_world_cards(path: Path) -> list[dict]:
    """World totals for scale, counted from the same Epoch file as the map."""
    with path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    mw = sum(float(r.get("Current power (MW)") or 0) for r in rows)
    common = {
        "group": "grid",
        "date": path.parent.name,
        "url": "https://epoch.ai/data/data-centers",
        "confidence": "primary",
    }
    return [
        {
            "id": "epoch-sites-covered",
            "label": "AI data centres Epoch tracks worldwide",
            "value": len(rows),
            "unit": "sites",
            **common,
        },
        {
            "id": "epoch-it-power",
            "label": "IT power live at those sites worldwide",
            "value": round(mw / 1000, 1),
            "unit": "GW",
            **common,
        },
    ]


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
                    parts.append(f"{mom_pct:+.1f}% on the month")
                if yoy_pct is not None:
                    parts.append(f"{yoy_pct:+.1f}% on the year")
                c["body"] = ", ".join(parts) if parts else None
                c["value"] = latest["usd_bn"]
                c["date"] = f"{latest['month']}-01"

    if generators:
        eia = _eia_gas_nuclear_gw(generators)
        cards.append(
            {
                "id": "eia-near-gas-nuclear",
                "group": "grid",
                "label": "New gas generation within 50 km of a mapped campus (EIA-860M)",
                "value": round(eia["gas_planned_gw"] + eia["gas_construction_gw"], 2),
                "unit": "GW",
                "date": eia_retrieved,
                "url": "https://www.eia.gov/electricity/data/eia860m/",
                "confidence": "primary",
                "body": (
                    f"{eia['gas_construction_gw']} GW under construction, "
                    f"{eia['gas_planned_gw']} GW planned. Plants of 100 MW or more."
                ),
            }
        )

    return cards