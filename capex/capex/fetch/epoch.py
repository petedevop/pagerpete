from __future__ import annotations

import zipfile
from pathlib import Path

from capex.fetch.common import cache_dir, download, write_atomic

EPOCH_ZIP = "https://epoch.ai/data/data_centers/data_centers.zip"


def fetch(*, refresh: bool = False) -> Path:
    dest_dir = cache_dir("epoch")
    zip_path = dest_dir / "data_centers.zip"
    download(EPOCH_ZIP, zip_path, refresh=refresh)
    names = ("data_centers.csv", "data_center_timelines.csv")
    try:
        with zipfile.ZipFile(zip_path) as zf:
            # Read both before writing either: one without the other is a broken download.
            data = {name: zf.read(name) for name in names}
        if not all(data.values()):
            raise ValueError("epoch: empty file in the ZIP")
    except (zipfile.BadZipFile, KeyError, ValueError):
        zip_path.unlink()
        raise
    for name in names:
        if refresh or not (dest_dir / name).is_file():
            write_atomic(dest_dir / name, data[name])
    return dest_dir