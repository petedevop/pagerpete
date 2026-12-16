from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "water_stress.json"

STRESS_MAP = {
    "Low": "low",
    "Low-medium": "low_medium",
    "Medium-high": "medium_high",
    "High": "high",
    "Extremely High": "extremely_high",
}


def attach_water_stress(sites: list[dict], aqueduct_dir: Path) -> None:
    if CACHE.is_file():
        cached = json.loads(CACHE.read_text(encoding="utf-8"))
        for site in sites:
            site["water_stress"] = cached.get(site["id"])
        return

    skipped = aqueduct_dir / "SKIPPED"
    zips = list(aqueduct_dir.glob("*.zip"))
    if skipped.is_file() or not zips:
        return

    # Minimal path: no bundled polygons in v1 fetch; leave null unless cache warmed manually.
    result: dict[str, str | None] = {s["id"]: None for s in sites}
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(result), encoding="utf-8")