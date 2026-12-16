from __future__ import annotations

from pathlib import Path

import httpx

from capex.fetch.common import cache_dir, download

# WRI Aqueduct 4.0 baseline water stress — country shapefile (large). Single attempt.
WRI_BASELINE_SHP_ZIP = (
    "https://gpkg.geos.ed.ac.uk/lwilkie1/data/wri_aqueduct40_baseline.zip"
)


def fetch(*, refresh: bool = False) -> Path:
    dest_dir = cache_dir("aqueduct")
    marker = dest_dir / "SKIPPED"
    if marker.is_file() and not refresh:
        return dest_dir
    try:
        zip_path = dest_dir / "aqueduct_baseline.zip"
        ua = {"User-Agent": "capex/1.0"}
        download(WRI_BASELINE_SHP_ZIP, zip_path, refresh=refresh, headers=ua)
        marker.unlink(missing_ok=True)
        return dest_dir
    except httpx.HTTPError:
        marker.write_text(
            "Aqueduct baseline download failed or unavailable; water_stress left null.\n",
            encoding="utf-8",
        )
        return dest_dir