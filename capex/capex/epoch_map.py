from __future__ import annotations

import calendar
import csv
import re
from pathlib import Path

from capex.geo import geocode_address, round_coord
from capex.source_norm import normalize_site_sources

STATUS_CONSTRUCTION = (
    "construction",
    "under construction",
    "building",
    "land clearing",
    "excavation",
)
STATUS_OPERATING = ("operating", "operational", "complete", "completed", "online")
STATUS_PAUSED = ("pause", "paused", "delay", "stalled")


def _strip_confidence(s: str) -> str:
    return re.sub(r"\s*#\w+\s*", "", s).strip()


def _parse_list_field(raw: str) -> list[str]:
    if not raw:
        return []
    parts = re.split(r",\s*", raw)
    return [_strip_confidence(p) for p in parts if p.strip()]


def state_from_address(address: str) -> str | None:
    m = re.search(r",\s*([A-Z]{2})\s*(?:\d{5})?\s*$", address or "")
    return m.group(1) if m else None


def slugify(name: str, state: str, address: str) -> str:
    place = ""
    m = re.search(r",\s*([^,]+),\s*" + re.escape(state), address or "")
    if m:
        place = m.group(1)
    else:
        place = state
    def part(s: str) -> str:
        s = s.lower()
        s = re.sub(r"[^a-z0-9]+", "-", s)
        return s.strip("-")[:40]

    return f"us-{state.lower()}-{part(place)}-{part(name)}"[:80]


def _map_status(power_mw: float | None, timeline_status: str | None) -> str:
    t = (timeline_status or "").lower()
    if any(k in t for k in STATUS_PAUSED):
        return "paused"
    if power_mw and power_mw > 50 and any(k in t for k in STATUS_OPERATING):
        return "operating"
    if any(k in t for k in STATUS_OPERATING) and power_mw and power_mw > 10:
        return "operating"
    if any(k in t for k in STATUS_CONSTRUCTION):
        return "construction"
    if "permit" in t:
        return "permitted"
    if power_mw and power_mw > 100:
        return "operating"
    if power_mw and power_mw > 0:
        return "construction"
    return "announced"


def load_timelines(path: Path) -> dict[str, list[dict]]:
    by_name: dict[str, list[dict]] = {}
    with path.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            by_name.setdefault(row["Data center"], []).append(row)
    for name in by_name:
        by_name[name].sort(key=lambda r: r.get("Date") or "")
    return by_name


def _month_end(iso_date: str) -> str:
    y, m, _ = iso_date.split("-")[:3]
    last = calendar.monthrange(int(y), int(m))[1]
    return f"{y}-{m}-{last:02d}"


def _timeline_planned_metrics(
    rows: list[dict], *, cutoff: str
) -> tuple[int | None, float | None, int | None]:
    """Epoch timeline backfill when the main CSV row has zero current MW/$ (cutoff YYYY-MM-DD)."""
    ceiling = _month_end(cutoff[:10])
    eligible = [r for r in rows if (r.get("Date") or "")[:10] <= ceiling] or rows
    best_mw = 0.0
    best_capex: float | None = None
    best_operating = 0.0
    for row in eligible:
        try:
            mw = float(row.get("IT power (MW)") or 0)
        except ValueError:
            mw = 0.0
        try:
            bld = float(row.get("Buildings operational") or 0)
        except ValueError:
            bld = 0.0
        if mw >= best_mw:
            best_mw = mw
            try:
                cap = float(row.get("Total capital cost (2025 USD billions)") or 0)
                best_capex = round(cap, 2) if cap else None
            except ValueError:
                pass
        if bld > 0 and mw > best_operating:
            best_operating = mw
    return (
        int(best_mw) if best_mw > 0 else None,
        best_capex,
        int(best_operating) if best_operating > 0 else None,
    )


def _timeline_announce_operate(rows: list[dict]) -> tuple[str | None, str | None]:
    announced: str | None = None
    first_power: str | None = None
    for row in rows:
        d = (row.get("Date") or "")[:7]
        if not d:
            continue
        if announced is None:
            announced = d
        it = row.get("IT power (MW)")
        try:
            mw = float(it) if it not in (None, "") else 0.0
        except ValueError:
            mw = 0.0
        if mw > 10 and first_power is None:
            first_power = d
    return announced, first_power


def epoch_to_sites(
    csv_path: Path,
    timelines_path: Path,
    *,
    refresh_geocode: bool = False,
    run_date: str,
) -> list[dict]:
    timelines = load_timelines(timelines_path) if timelines_path.is_file() else {}
    sites: list[dict] = []
    with csv_path.open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if row.get("Country") != "United States":
                continue
            address = row.get("Address") or ""
            state = state_from_address(address)
            if not state:
                continue
            name = row.get("Name") or "Unknown"
            coords = geocode_address(f"{address}, USA", refresh=refresh_geocode)
            if not coords:
                continue
            lat, lon = round_coord(coords[0]), round_coord(coords[1])
            try:
                power = float(row.get("Current power (MW)") or 0) or None
            except ValueError:
                power = None
            try:
                capex = float(row.get("Current total capital cost (2025 USD billions)") or 0)
                capex = round(capex, 2) if capex else None
            except ValueError:
                capex = None
            tl = timelines.get(name, [])
            latest_status = tl[-1].get("Construction status") if tl else None
            announced, first_power = _timeline_announce_operate(tl)
            tl_mw, tl_capex, tl_operating = _timeline_planned_metrics(tl, cutoff=run_date)
            if not power and tl_mw:
                power = float(tl_mw)
            if not capex and tl_capex:
                capex = tl_capex
            owner = _strip_confidence(row.get("Owner") or "")
            users = _parse_list_field(row.get("Users") or "")
            sources = ["epoch"]
            sel = row.get("Selected Sources") or ""
            for link in re.findall(r"https?://[^\s\])>]+", sel):
                sources.append(link.rstrip(".,)"))
            status = _map_status(power, latest_status)
            mw_operating: int | None = None
            if power and status == "operating":
                mw_operating = int(power)
            elif tl_operating and status == "operating":
                mw_operating = tl_operating
            sources_norm = normalize_site_sources(list(dict.fromkeys(sources))[:12])
            sites.append(
                {
                    "id": slugify(name, state, address),
                    "name": name,
                    "state": state,
                    "lat": lat,
                    "lon": lon,
                    "operator": owner or None,
                    "tenants": users,
                    "tickers": [],
                    "status": status,
                    "mw_planned": int(power) if power else None,
                    "mw_operating": mw_operating,
                    "mw_basis": "it",
                    "capex_usd_bn": capex,
                    "first_power": first_power,
                    "announced": announced,
                    "power": ["grid"],
                    "water_stress": None,
                    "financing": ["unknown"],
                    "flags": [],
                    "sources": sources_norm,
                    "first_seen": run_date,
                }
            )
    return sites