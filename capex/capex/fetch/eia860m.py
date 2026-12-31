from __future__ import annotations

import re
import shutil
from pathlib import Path

import httpx

from capex.fetch.common import cache_dir, today_stamp, write_atomic

EIA_INDEX = "https://www.eia.gov/electricity/data/eia860m/"


def _candidate_urls(html: str) -> list[str]:
    paths = re.findall(r'href="(/electricity/data/eia860m(?:/archive)?/xls/[^"]+\.xlsx)"', html)
    ordered: list[str] = []
    for p in paths:
        url = "https://www.eia.gov" + p
        if url not in ordered:
            ordered.append(url)
    return ordered


def _is_xlsx(data: bytes) -> bool:
    return data[:2] == b"PK"


def fetch(*, refresh: bool = False) -> Path:
    dest_dir = cache_dir("eia860m")
    dest = dest_dir / "eia860m.xlsx"
    if dest.is_file() and not refresh:
        return dest_dir

    try:
        with httpx.Client(timeout=90.0, follow_redirects=True) as client:
            index = client.get(EIA_INDEX)
            index.raise_for_status()
            last_err = "no workbook linked"
            for url in _candidate_urls(index.text):
                try:
                    resp = client.get(url)
                except httpx.HTTPError as exc:
                    last_err = str(exc)
                    continue
                if resp.status_code != 200 or not _is_xlsx(resp.content):
                    last_err = f"{url} returned no workbook"
                    continue
                write_atomic(dest, resp.content)
                (dest_dir / "retrieved.txt").write_text(
                    f"{today_stamp()}\n{url}\n",
                    encoding="utf-8",
                )
                return dest_dir
        raise httpx.HTTPError(f"eia860m: {last_err}")
    except httpx.HTTPError:
        # Leave no half-made folder: the build then uses last month's file.
        if not dest.is_file():
            shutil.rmtree(dest_dir)
        raise
