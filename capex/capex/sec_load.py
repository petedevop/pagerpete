from __future__ import annotations

import json
from pathlib import Path


def load_sec_capex_quarters(raw_sec: Path) -> list[dict]:
    """Load companyfacts JSON from dated cache subdirs."""
    from capex.fetch.sec_xbrl import CIKS, quarters_from_companyfacts

    if not raw_sec.is_dir():
        return []
    rows: list[dict] = []
    for jf in sorted(raw_sec.glob("**/*.json")):
        if jf.stem.endswith(".missing"):
            continue
        if jf.stem.upper() not in CIKS:
            continue
        payload = json.loads(jf.read_text(encoding="utf-8"))
        rows.extend(quarters_from_companyfacts(payload, jf.stem.upper()))
    return rows
