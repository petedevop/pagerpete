from __future__ import annotations

import re
from collections import Counter
from pathlib import Path

from capex.geo import haversine_km, nearest_site_id, round_coord

GAS_TECH = {
    "Natural Gas Fired Combustion Turbine": "gas_ct",
    "Natural Gas Fired Combined Cycle": "gas_cc",
    "Natural Gas Internal Combustion Engine": "gas_recip",
}
CONSTRUCTION_STATUS = {"U", "V", "TS"}
PLANNED_STATUS = {"P", "L", "T", "OT", "TS"}


def status_code_of(raw: str | None) -> str:
    """EIA writes "(U) Under construction, ..." in newer workbooks and "U" in older ones."""
    text = str(raw or "").strip().upper()
    m = re.match(r"\((\w+)\)", text)
    return m.group(1) if m else text


def _map_status(code: str | None, sheet: str) -> str:
    c = status_code_of(code)
    if sheet == "Operating":
        return "operating"
    if c in CONSTRUCTION_STATUS:
        return "construction"
    return "planned"


def _online(planned_month, planned_year) -> str | None:
    if planned_year is None:
        return None
    try:
        y = int(planned_year)
    except (TypeError, ValueError):
        return None
    m = 6
    if planned_month:
        try:
            m = int(planned_month)
        except (TypeError, ValueError):
            pass
    return f"{y:04d}-{m:02d}"


def parse_generators(
    xlsx: Path, sites: list[dict], tickers_map: dict, counts: Counter | None = None
) -> list[dict]:
    from openpyxl import load_workbook

    wb = load_workbook(xlsx, read_only=True, data_only=True)
    records: list[dict] = []
    counts = Counter() if counts is None else counts
    for sheet in ("Planned", "Operating"):
        if sheet not in wb.sheetnames:
            continue
        ws = wb[sheet]
        rows = ws.iter_rows(min_row=4, values_only=True)
        hdr = list(ws.iter_rows(min_row=3, max_row=3, values_only=True))[0]
        idx = {h: i for i, h in enumerate(hdr) if h}

        def col(row, name):
            i = idx.get(name)
            return row[i] if i is not None and i < len(row) else None

        for row in rows:
            if col(row, "Plant ID") is None:
                continue  # Footnotes below the table.
            counts["rows_in"] += 1
            tech_raw = col(row, "Technology")
            if sheet == "Operating":
                if str(tech_raw) != "Nuclear":
                    counts["other technology"] += 1
                    continue
                tech = "nuclear"
            else:
                tech = GAS_TECH.get(str(tech_raw))
                if not tech:
                    counts["other technology"] += 1
                    continue
            mw = col(row, "Nameplate Capacity (MW)")
            try:
                mw_f = float(mw)
            except (TypeError, ValueError):
                continue
            if mw_f < 50:
                counts["unit under 50 MW"] += 1
                continue
            state = col(row, "Plant State")
            lat, lon = col(row, "Latitude"), col(row, "Longitude")
            if lat is None or lon is None:
                continue
            plant_id = col(row, "Plant ID")
            gen_id = col(row, "Generator ID")
            ent = col(row, "Entity Name")
            status_code = col(row, "Status")
            status = _map_status(status_code, sheet)
            gid = f"eia-{plant_id}-{gen_id}"
            owner = str(ent or "")
            tickers: list[str] = []
            for name, meta in tickers_map.items():
                if name.lower() in owner.lower():
                    tickers.append(meta["ticker"])
            eia_status = status_code_of(status_code)
            records.append(
                {
                    "id": gid,
                    "plant_id": str(plant_id or ""),
                    "eia_status": eia_status,
                    "name": str(col(row, "Plant Name") or ""),
                    "state": str(state or ""),
                    "lat": round_coord(float(lat)),
                    "lon": round_coord(float(lon)),
                    "tech": tech,
                    "mw": int(round(mw_f)),
                    "status": status,
                    "online": _online(
                        col(row, "Planned Operation Month"),
                        col(row, "Planned Operation Year"),
                    ),
                    "near_site": None,
                    "owner": owner,
                    "tickers": sorted(set(tickers)),
                }
            )

    # Aggregate gas at plant+tech to save bytes (sum MW).
    agg: dict[tuple, dict] = {}
    for g in records:
        if g["tech"] == "nuclear":
            key = (g["id"],)
        else:
            key = (g["name"], g["state"], g["tech"], g["status"])
        if key not in agg:
            agg[key] = {**g}
        else:
            agg[key]["mw"] += g["mw"]
            agg[key]["id"] = f"eia-{g['state']}-{key[2]}-{agg[key]['mw']}"[:40]
            if g.get("plant_id") and g["plant_id"] not in str(agg[key].get("plant_id", "")):
                prev = str(agg[key].get("plant_id") or "")
                agg[key]["plant_id"] = f"{prev},{g['plant_id']}".strip(",")[:60]

    out = list(agg.values())
    for g in out:
        g["near_site"] = nearest_site_id(g["lat"], g["lon"], sites)
    # Gas near a campus comes first, so the row limit below can never cut it from the totals.
    out.sort(
        key=lambda x: (
            not (x["near_site"] and x["tech"] != "nuclear"),
            -x["mw"],
            x["state"],
            x["id"],
        )
    )
    # Budget: keep gas ≥100 MW; all nuclear operating
    trimmed = [g for g in out if g["tech"] == "nuclear" or g["mw"] >= 100]
    counts["merged into the same plant"] = len(records) - len(out)
    counts["small or far from a campus"] = len(out) - len(trimmed[:120])
    counts["rows_out"] = len(trimmed[:120])
    return trimmed[:120]

def planned_generators(xlsx: Path, sites: list[dict]) -> list[dict]:
    """Every proposed generator in the US, any technology, with its nearest campus."""
    from openpyxl import load_workbook

    ws = load_workbook(xlsx, read_only=True, data_only=True)["Planned"]
    rows = ws.iter_rows(min_row=3, values_only=True)
    header = [str(h) for h in next(rows)]
    out: list[dict] = []
    for values in rows:
        r = dict(zip(header, values, strict=False))
        if r.get("Plant ID") is None:
            continue
        lat, lon = r["Latitude"], r["Longitude"]
        near, km = None, None
        if isinstance(lat, int | float) and isinstance(lon, int | float):
            km, near = min((haversine_km(lat, lon, s["lat"], s["lon"]), s["id"]) for s in sites)
        code = status_code_of(r["Status"])
        out.append(
            {
                "plant_id": int(r["Plant ID"]),
                "generator_id": str(r["Generator ID"]),
                "plant": str(r["Plant Name"]).strip(),
                "owner": str(r["Entity Name"]).strip(),
                "state": r["Plant State"],
                "county": r["County"],
                "grid": r["Balancing Authority Code"],
                "technology": r["Technology"],
                "mw": float(r["Nameplate Capacity (MW)"]),
                "status_code": code,
                "status": re.sub(r"^\(\w+\)\s*", "", str(r["Status"])),
                "online": _online(r["Planned Operation Month"], r["Planned Operation Year"]),
                "lat": lat if km is not None else None,
                "lon": lon if km is not None else None,
                "nearest_site": near,
                "km_to_site": round(km, 1) if km is not None else None,
            }
        )
    out.sort(key=lambda g: (-g["mw"], g["plant_id"], g["generator_id"]))
    return out
