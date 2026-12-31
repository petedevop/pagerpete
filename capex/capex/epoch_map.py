from __future__ import annotations

import csv
import re
from pathlib import Path

from capex.geo import geocode_address, override_by_name, round_coord
from capex.source_norm import normalize_site_sources

# Whole words only: free text also says things like "a 6-month delay after Building 4"
# about buildings that do not exist yet, which is not a paused campus.
PAUSED_RE = re.compile(r"\b(paused|stalled|halted|suspended|on hold)\b", re.I)


def _strip_confidence(s: str) -> str:
    return re.sub(r"\s*#\w+\s*", "", s).strip()


def _parse_list_field(raw: str) -> list[str]:
    if not raw:
        return []
    parts = re.split(r",\s*", raw)
    return [_strip_confidence(p) for p in parts if p.strip()]


STATE_NAMES = {
    "Arizona": "AZ",
    "Mississippi": "MS",
    "Nebraska": "NE",
    "New Jersey": "NJ",
}


def state_from_address(address: str) -> str | None:
    """Two-letter state from Epoch's free-text address, which has no fixed format."""
    text = re.sub(r",?\s*USA\s*$", "", (address or "").strip())
    m = re.search(r"\b([A-Z]{2}),?\s+\d{5}\b", text) or re.search(r",\s*([A-Z]{2})$", text)
    if m:
        return m.group(1)
    return next((code for name, code in STATE_NAMES.items() if name in text), None)


def locate(name: str, address: str, *, refresh: bool = False) -> tuple[str, float, float]:
    """State and campus point. Raises instead of dropping a campus it cannot place."""
    known = override_by_name(name)
    if known:
        return known
    state = state_from_address(address)
    coords = geocode_address(f"{address}, USA", refresh=refresh) if state else None
    if not coords and state:
        # Street not in OpenStreetMap: use the town, with its postcode when there is one.
        town = re.sub(r",?\s*USA\s*$", "", address.strip()).split(",", 1)[-1].strip()
        # A bare "WY 82007" is not a town, and OpenStreetMap guesses a wrong place for it.
        if not re.fullmatch(r"[A-Z]{2}(,?\s+\d{5})?", town):
            coords = geocode_address(f"{town}, USA", refresh=refresh)
    if not state or not coords:
        raise SystemExit(
            f"cannot place {name!r} ({address!r}): add it to by_name in "
            "curated/geocode_overrides.yaml"
        )
    return state, coords[0], coords[1]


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


def _map_status(operating_mw: int | None, note: str | None) -> str:
    """Status from measured power first; the latest dated note decides what is not yet live."""
    if operating_mw:
        return "operating"
    note = note or ""
    if PAUSED_RE.search(note):
        return "paused"
    if note:
        return "construction"
    return "announced"


def latest_row(rows: list[dict], *, cutoff: str) -> dict | None:
    """Newest timeline row dated on or before the cutoff (rows after it are forecasts)."""
    past = [r for r in rows if r.get("Date") and r["Date"][:10] <= cutoff[:10]]
    return max(past, key=lambda r: r["Date"]) if past else None


def _row_mw(row: dict | None) -> int | None:
    if not row:
        return None
    try:
        live = float(row.get("Buildings operational") or 0) > 0
        mw = float(row.get("IT power (MW)") or 0)
    except ValueError:
        return None
    return int(mw) or None if live else None


def _row_capex(row: dict) -> float | None:
    try:
        return round(float(row.get("Total capital cost (2025 USD billions)") or 0), 2) or None
    except ValueError:
        return None


def load_timelines(path: Path) -> dict[str, list[dict]]:
    by_name: dict[str, list[dict]] = {}
    with path.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            by_name.setdefault(row["Data center"], []).append(row)
    for name in by_name:
        by_name[name].sort(key=lambda r: r.get("Date") or "")
    return by_name


def full_build_mw(rows: list[dict], current: float | None) -> int | None:
    """IT power once every building Epoch tracks is running, forecasts included."""
    peak = max((float(r.get("IT power (MW)") or 0) for r in rows), default=0.0)
    return int(max(peak, current or 0)) or None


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
            name = row.get("Name") or "Unknown"
            state, lat, lon = locate(name, address, refresh=refresh_geocode)
            lat, lon = round_coord(lat), round_coord(lon)
            try:
                current = float(row.get("Current power (MW)") or 0) or None
            except ValueError:
                current = None
            try:
                capex = float(row.get("Current total capital cost (2025 USD billions)") or 0)
                capex = round(capex, 2) if capex else None
            except ValueError:
                capex = None
            tl = timelines.get(name, [])
            latest = latest_row(tl, cutoff=run_date)
            announced, first_power = _timeline_announce_operate(tl)
            owner = _strip_confidence(row.get("Owner") or "")
            users = _parse_list_field(row.get("Users") or "")
            sources = ["epoch"]
            sel = row.get("Selected Sources") or ""
            for link in re.findall(r"https?://[^\s\])>]+", sel):
                sources.append(link.rstrip(".,)"))
            # No timeline: fall back to Epoch's own "current power" column.
            mw_operating = _row_mw(latest) if tl else (int(current) if current else None)
            if tl:
                # Same dated row as the power, so money and megawatts can't disagree by a day.
                capex = _row_capex(latest) if mw_operating else None
            status = _map_status(
                mw_operating, latest.get("Construction status") if latest else None
            )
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
                    "mw_planned": full_build_mw(tl, current),
                    "mw_operating": mw_operating,
                    "mw_basis": "it",
                    "capex_usd_bn": capex,
                    # Epoch costs the whole campus: servers, building, cooling and power.
                    "capex_scope": "full_stack_it",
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
