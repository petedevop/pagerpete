from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path

from capex.fetch.common import cache_dir, download

PRIVSA_URL = "https://www.census.gov/construction/c30/xlsx/privsatime.xlsx"


def fetch(*, refresh: bool = False) -> Path:
    dest_dir = cache_dir("census_c30")
    xlsx_path = dest_dir / "privsatime.xlsx"
    download(PRIVSA_URL, xlsx_path, refresh=refresh)
    if xlsx_path.read_bytes()[:2] != b"PK":
        xlsx_path.unlink()
        raise ValueError("census_c30: not a workbook")
    (dest_dir / "source.txt").write_text(PRIVSA_URL, encoding="utf-8")
    return dest_dir


def _month_key(label: str) -> str | None:
    if not label or not isinstance(label, str):
        return None
    # A trailing p (preliminary) or r (revised) marks the figure, as in "Sep-26r".
    m = re.match(r"^([A-Za-z]{3})-(\d{2})[pr]?$", label.strip())
    if not m:
        return None
    mon, yy = m.group(1), int(m.group(2))
    year = 2000 + yy
    try:
        dt = datetime.strptime(f"{mon} {year}", "%b %Y")
    except ValueError:
        return None
    return dt.strftime("%Y-%m")


def load_construction_spend(cache: Path) -> list[dict]:
    from openpyxl import load_workbook

    xlsx = cache / "privsatime.xlsx"
    if not xlsx.is_file():
        return []
    wb = load_workbook(xlsx, read_only=True, data_only=True)
    ws = wb["Private SA"]
    rows = list(ws.iter_rows(values_only=True))
    if len(rows) < 5:
        return []
    hdr = rows[3]
    try:
        dc_idx = list(hdr).index("Data center")
    except ValueError:
        return []
    out: list[dict] = []
    for row in rows[4:]:
        month = _month_key(row[0] if row else None)
        if not month or month < "2022-01":
            continue
        val = row[dc_idx] if len(row) > dc_idx else None
        if val is None or not isinstance(val, int | float):
            continue
        out.append({"month": month, "usd_bn": round(float(val) / 1000.0, 2)})
    out.sort(key=lambda r: r["month"])
    for prev, row in zip(out, out[1:], strict=False):
        y, m = map(int, prev["month"].split("-"))
        if row["month"] != (f"{y + 1}-01" if m == 12 else f"{y}-{m + 1:02d}"):
            raise SystemExit(f"census: months missing between {prev['month']} and {row['month']}")
    return out
