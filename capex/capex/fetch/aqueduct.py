from __future__ import annotations

from pathlib import Path

import httpx

from capex.fetch.common import cache_dir

# WRI Aqueduct 4.0 baseline water stress — country shapefile (large). Single attempt.
WRI_BASELINE_SHP_ZIP = "https://files.wri.org/aqueduct/aqueduct-4-0-water-risk-data.zip"


def fetch(*, refresh: bool = False) -> Path:
    dest_dir = cache_dir("aqueduct")
    marker = dest_dir / "SKIPPED"
    if marker.is_file() and not refresh:
        return dest_dir
    try:
        zip_path = dest_dir / "aqueduct_baseline.zip"
        ua = {"User-Agent": "PagerPete pete@pagerpete.com (capex pipeline)"}
        if not zip_path.is_file() or refresh:
            dest_dir.mkdir(parents=True, exist_ok=True)
            with httpx.Client(timeout=600.0, follow_redirects=True, headers=ua) as client:
                with client.stream("GET", WRI_BASELINE_SHP_ZIP) as resp:
                    resp.raise_for_status()
                    with zip_path.open("wb") as out:
                        for chunk in resp.iter_bytes(chunk_size=1024 * 1024):
                            out.write(chunk)
        marker.unlink(missing_ok=True)
        return dest_dir
    except (httpx.HTTPError, OSError) as exc:
        print(f"aqueduct: download failed: {exc}")
        marker.write_text(
            "Aqueduct baseline download failed or unavailable; water_stress left null.\n",
            encoding="utf-8",
        )
        return dest_dir