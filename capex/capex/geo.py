"""Geodesy, US bounds, geocoding (OpenStreetMap Nominatim)."""
from __future__ import annotations

import json
import math
import re
import time
from pathlib import Path

import httpx
import yaml

ROOT = Path(__file__).resolve().parents[1]
GEOCODE_CACHE = ROOT / "data" / "cache" / "geocode.json"
GEOCODE_OVERRIDES = ROOT / "curated" / "geocode_overrides.yaml"

# CONUS, Alaska, Hawaii rough bounding boxes (WGS84).
US_REGIONS = [
    (-124.9, 24.5, -66.9, 49.5),
    (-179.5, 51.0, -129.0, 71.5),
    (-160.5, 18.8, -154.5, 22.5),
]

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def in_us(lat: float, lon: float) -> bool:
    for w, s, e, n in US_REGIONS:
        if w <= lon <= e and s <= lat <= n:
            return True
    return False


def nearest_site_id(
    lat: float, lon: float, sites: list[dict], max_km: float = 50.0
) -> str | None:
    best: tuple[float, str] | None = None
    for site in sites:
        slat, slon = site.get("lat"), site.get("lon")
        if slat is None or slon is None:
            continue
        d = haversine_km(lat, lon, float(slat), float(slon))
        if d <= max_km and (best is None or d < best[0]):
            best = (d, site["id"])
    return best[1] if best else None


def _load_geocode_cache() -> dict[str, dict]:
    if GEOCODE_CACHE.is_file():
        return json.loads(GEOCODE_CACHE.read_text(encoding="utf-8"))
    return {}


def _save_geocode_cache(cache: dict[str, dict]) -> None:
    GEOCODE_CACHE.parent.mkdir(parents=True, exist_ok=True)
    GEOCODE_CACHE.write_text(json.dumps(cache, indent=2), encoding="utf-8")


def _geocode_override(key: str) -> tuple[float, float] | None:
    if not GEOCODE_OVERRIDES.is_file():
        return None
    raw = yaml.safe_load(GEOCODE_OVERRIDES.read_text(encoding="utf-8")) or {}
    entry = raw.get(key)
    if not entry or entry.get("lat") is None:
        return None
    return float(entry["lat"]), float(entry["lon"])


def override_by_name(name: str) -> tuple[str, float, float] | None:
    """Hand-placed campuses, for rows whose address is blank or cannot be looked up."""
    if not GEOCODE_OVERRIDES.is_file():
        return None
    raw = yaml.safe_load(GEOCODE_OVERRIDES.read_text(encoding="utf-8")) or {}
    entry = (raw.get("by_name") or {}).get(name)
    return (entry["state"], float(entry["lat"]), float(entry["lon"])) if entry else None


def geocode_address(address: str, *, refresh: bool = False) -> tuple[float, float] | None:
    """Campus centroid via Nominatim; cache by normalised address. Source: OSM."""
    key = re.sub(r"\s+", " ", address.strip().lower())
    override = _geocode_override(key)
    if override:
        return override
    cache = _load_geocode_cache()
    if not refresh and key in cache:
        entry = cache[key]
        if entry.get("lat") is not None:
            return float(entry["lat"]), float(entry["lon"])
        retry = _geocode_override(key)
        if retry:
            return retry
        return None

    time.sleep(1.1)
    params = {"q": address, "format": "json", "limit": 1, "countrycodes": "us"}
    headers = {"User-Agent": "pagerpete-capex/1.0 (research; contact via pagerpete.com)"}
    with httpx.Client(timeout=30.0, headers=headers) as client:
        resp = client.get(NOMINATIM_URL, params=params)
        resp.raise_for_status()
        data = resp.json()
    if not data:
        cache[key] = {"lat": None, "lon": None, "source": "nominatim", "query": address}
        _save_geocode_cache(cache)
        return None
    lat, lon = float(data[0]["lat"]), float(data[0]["lon"])
    cache[key] = {
        "lat": lat,
        "lon": lon,
        "source": "https://nominatim.openstreetmap.org/",
        "query": address,
    }
    _save_geocode_cache(cache)
    return lat, lon


def round_coord(x: float) -> float:
    return round(x, 2)