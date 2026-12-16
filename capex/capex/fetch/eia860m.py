from __future__ import annotations

import re
from pathlib import Path

import httpx

from capex.fetch.common import cache_dir, today_stamp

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

    with httpx.Client(timeout=90.0, follow_redirects=True) as client:
        html = client.get(EIA_INDEX).text
        last_err: str | None = None
        for url in _candidate_urls(html):
            try:
                resp = client.get(url)
                if resp.status_code != 200:
                    continue
                if not _is_xlsx(resp.content):
                    last_err = f"{url} returned non-xlsx"
                    continue
                dest.write_bytes(resp.content)
                (dest_dir / "retrieved.txt").write_text(
                    f"{today_stamp()}\n{url}\n",
                    encoding="utf-8",
                )
                return dest_dir
            except httpx.HTTPError as exc:
                last_err = str(exc)
    # Bundled fallback for tests / offline (December 2025 archive).
    note = dest_dir / "FETCH_FAILED.txt"
    note.write_text(last_err or "no workbook", encoding="utf-8")
    root = Path(__file__).resolve().parents[2]
    fixture = root / "tests" / "fixtures" / "eia860m_december2025.xlsx"
    if fixture.is_file():
        dest.write_bytes(fixture.read_bytes())
        (dest_dir / "retrieved.txt").write_text(f"fixture\n{fixture}\n", encoding="utf-8")
    return dest_dir