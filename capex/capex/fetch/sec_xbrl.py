from __future__ import annotations

import os
import time
from datetime import date
from pathlib import Path

import httpx

from capex.fetch.common import cache_dir, write_atomic

DEFAULT_USER_AGENT = "PagerPete pete@pagerpete.com"

# NBIS is left out: its only capex tag in the API covers a sliver of its real spend.
CIKS = {
    "MSFT": "0000789019",
    "GOOGL": "0001652044",
    "AMZN": "0001018724",
    "META": "0001326801",
    "ORCL": "0001341439",
    "DLR": "0001297996",
    "EQIX": "0001101239",
    "CRWV": "0001769628",
    "IREN": "0001878848",
    "APLD": "0001144879",
    "WULF": "0001083301",
    "CORZ": "0001839341",
    "HUT": "0001964789",
    "CIFR": "0001819989",
}

# Issuers change tags over time, so take whichever one the newest filing uses.
CONCEPTS = [
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "PaymentsToAcquireProductiveAssets",
    "PaymentsToAcquireOtherPropertyPlantAndEquipment",
]
MAX_QUARTERS = 12


def sec_user_agent() -> str:
    return os.environ.get("SEC_USER_AGENT", "").strip() or DEFAULT_USER_AGENT



def fetch(*, refresh: bool = False) -> Path:
    dest_dir = cache_dir("sec_xbrl")
    ua = sec_user_agent()
    headers = {"User-Agent": ua, "Accept-Encoding": "gzip, deflate"}
    (dest_dir / "SKIPPED").unlink(missing_ok=True)
    for ticker, cik in CIKS.items():
        out = dest_dir / f"{ticker}.json"
        if out.is_file() and not refresh:
            continue
        url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"
        time.sleep(0.25)
        with httpx.Client(timeout=60.0, headers=headers) as client:
            resp = client.get(url)
            if resp.status_code == 404:
                (dest_dir / f"{ticker}.missing").write_text(url, encoding="utf-8")
                continue
            resp.raise_for_status()
            resp.json()  # a page that is not JSON must not become the newest copy
            write_atomic(out, resp.content)
    return dest_dir


def _days(start: str, end: str) -> int:
    return (date.fromisoformat(end) - date.fromisoformat(start)).days


def _is_quarter(days: int) -> bool:
    return 80 <= days <= 100


def _first_filed(units: list[dict]) -> dict[tuple[str, str], dict]:
    """One fact per exact period, from the filing that first reported it.

    Every 10-Q repeats last year's figure as a comparative, and `fy`/`fp` describe the
    filing, not the fact. Keying on them (or keeping the latest filing) returns last
    year's number stamped with this year's date, so key on start and end instead.
    """
    facts: dict[tuple[str, str], dict] = {}
    for item in units:
        if item.get("form") not in ("10-Q", "10-K", "10-Q/A", "10-K/A"):
            continue
        start, end, filed = item.get("start"), item.get("end"), item.get("filed")
        if not (start and end and filed) or item.get("val") is None:
            continue
        seen = facts.get((start, end))
        if seen is None or filed < seen["filed"]:
            facts[(start, end)] = item
    return facts


def quarters_from_companyfacts(payload: dict, ticker: str) -> list[dict]:
    """Discrete quarterly capex ($bn), newest first, dated by when each was first filed."""
    us_gaap = payload.get("facts", {}).get("us-gaap", {})
    options = [
        _first_filed(us_gaap.get(c, {}).get("units", {}).get("USD", [])) for c in CONCEPTS
    ]
    facts = max(options, key=lambda f: max((end for _, end in f), default=""))

    quarters: dict[str, dict] = {}
    for (start, end), item in facts.items():
        val = float(item["val"])
        if not _is_quarter(_days(start, end)):
            # Year-to-date figure: subtract the YTD that ended one quarter earlier.
            prior = [
                float(f["val"])
                for (s, e), f in facts.items()
                if s == start and e < end and _is_quarter(_days(e, end))
            ]
            if not prior:
                continue
            val -= prior[0]
        if val < 0:
            continue
        row = {
            "ticker": ticker,
            "period_end": end,
            "filed": item["filed"],
            "known_at": f"{item['filed']}T00:00:00Z",
            "usd_bn": round(val / 1e9, 3),
        }
        if end not in quarters or row["filed"] < quarters[end]["filed"]:
            quarters[end] = row
    return sorted(quarters.values(), key=lambda q: q["period_end"], reverse=True)[:MAX_QUARTERS]
