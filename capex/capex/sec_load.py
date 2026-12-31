from __future__ import annotations

import json
from pathlib import Path


def load_sec_capex_quarters(raw_sec: Path) -> list[dict]:
    """Quarterly capex from the newest download for each company."""
    from capex.fetch.sec_xbrl import CIKS, quarters_from_companyfacts

    if not raw_sec.is_dir():
        return []
    # Every weekly fetch leaves a folder, so keep each company's newest file only.
    newest = {p.stem: p for p in sorted(raw_sec.glob("*/*.json")) if p.stem in CIKS}
    rows: list[dict] = []
    for ticker, path in newest.items():
        payload = json.loads(path.read_text(encoding="utf-8"))
        rows.extend(quarters_from_companyfacts(payload, ticker))
    return rows
