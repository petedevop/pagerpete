from __future__ import annotations

import zipfile
from pathlib import Path

from capex.fetch.common import cache_dir, download

EPOCH_ZIP = "https://epoch.ai/data/data_centers/data_centers.zip"


def fetch(*, refresh: bool = False) -> Path:
    dest_dir = cache_dir("epoch")
    zip_path = dest_dir / "data_centers.zip"
    download(EPOCH_ZIP, zip_path, refresh=refresh)
    with zipfile.ZipFile(zip_path) as zf:
        for name in (
            "data_centers.csv",
            "data_center_timelines.csv",
        ):
            out = dest_dir / name
            if refresh or not out.is_file():
                out.write_bytes(zf.read(name))
    return dest_dir