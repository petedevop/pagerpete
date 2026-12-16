from __future__ import annotations

import os
import time
from pathlib import Path

import httpx

from capex.fetch.common import cache_dir

CIKS = {
    "MSFT": "0000789019",
    "GOOGL": "0001652044",
    "AMZN": "0001018724",
    "META": "0001326801",
    "ORCL": "0001341439",
    "CRWV": "0001769628",
    "NBIS": "0001995807",
    "IREN": "0001878848",
    "APLD": "0001144879",
    "WULF": "0001083301",
    "CORZ": "0001839341",
    "HUT": "0001964789",
    "CIFR": "0001819989",
}

CONCEPTS = [
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "PaymentsToAcquireProductiveAssets",
]


def fetch(*, refresh: bool = False) -> Path:
    dest_dir = cache_dir("sec_xbrl")
    ua = os.environ.get("SEC_USER_AGENT", "").strip()
    if not ua:
        print("sec_xbrl: skipped — set SEC_USER_AGENT per SEC fair access policy")
        (dest_dir / "SKIPPED").write_text("SEC_USER_AGENT unset\n", encoding="utf-8")
        return dest_dir

    headers = {"User-Agent": ua, "Accept-Encoding": "gzip, deflate"}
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
            out.write_text(resp.text, encoding="utf-8")
    return dest_dir


def quarters_from_companyfacts(payload: dict, ticker: str) -> list[dict]:
    """Derive discrete quarterly capex ($bn) from YTD cash-flow facts."""
    facts = payload.get("facts", {})
    us_gaap = facts.get("us-gaap", {})
    rows: list[dict] = []
    for concept in CONCEPTS:
        if concept not in us_gaap:
            continue
        units = us_gaap[concept].get("units", {}).get("USD", [])
        for item in units:
            if item.get("form") not in ("10-Q", "10-K"):
                continue
            fp = item.get("fp")
            fy = item.get("fy")
            val = item.get("val")
            filed = item.get("filed")
            end = item.get("end")
            if val is None or fy is None or fp is None or filed is None:
                continue
            rows.append(
                {
                    "ticker": ticker,
                    "fy": int(fy),
                    "fp": str(fp),
                    "end": end,
                    "filed": filed,
                    "ytd_usd": float(val),
                    "concept": concept,
                }
            )
        break

    by_fy: dict[int, list[dict]] = {}
    for r in rows:
        by_fy.setdefault(r["fy"], []).append(r)

    quarters: list[dict] = []
    for fy, frows in sorted(by_fy.items()):
        frows.sort(key=lambda x: {"Q1": 1, "Q2": 2, "Q3": 3, "FY": 4}.get(x["fp"], 9))
        prev = 0.0
        for r in frows:
            if r["fp"] == "FY":
                q_val = r["ytd_usd"] - prev if prev else r["ytd_usd"]
            else:
                q_val = r["ytd_usd"] - prev
                prev = r["ytd_usd"]
            quarters.append(
                {
                    "ticker": ticker,
                    "period_end": r["end"],
                    "filed": r["filed"],
                    "usd_bn": round(q_val / 1e9, 3),
                }
            )
    quarters.sort(key=lambda q: (q["period_end"], q["filed"]), reverse=True)
    return quarters[:12]