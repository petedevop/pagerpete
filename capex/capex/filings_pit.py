"""Company figures as each was first reported, and again whenever a later filing changed it.

A backtest must only see what was public that day, so every row carries the date it was filed.
"""

from __future__ import annotations

import json
from pathlib import Path

from capex.fetch.sec_xbrl import CIKS, CONCEPTS

# Our name for the measure, and the tags issuers use for it.
MEASURES: dict[str, list[str]] = {
    "capex_paid": CONCEPTS,
    "capex_owed": ["CapitalExpendituresIncurredButNotYetPaid"],
    "property_net": ["PropertyPlantAndEquipmentNet"],
    "construction_in_progress": ["ConstructionInProgressGross"],
    "finance_leases": ["FinanceLeaseLiability"],
    "finance_leases_added": ["RightOfUseAssetObtainedInExchangeForFinanceLeaseLiability"],
    "purchase_commitments": [
        "UnrecordedUnconditionalPurchaseObligationBalanceSheetAmount",
        "PurchaseObligation",
        "LongTermPurchaseCommitmentAmount",
    ],
    "revenue": ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues"],
}
SINCE = "2022-01-01"
FORMS = ("10-Q", "10-K", "10-Q/A", "10-K/A")


def company_facts(raw_sec: Path) -> list[dict]:
    newest = {p.stem: p for p in sorted(raw_sec.glob("*/*.json")) if p.stem in CIKS}
    rows: list[dict] = []
    for ticker, path in newest.items():
        gaap = json.loads(path.read_text(encoding="utf-8")).get("facts", {}).get("us-gaap", {})
        for measure, tags in MEASURES.items():
            for tag in tags:
                facts = gaap.get(tag, {}).get("units", {}).get("USD", [])
                rows += _revisions(ticker, measure, tag, facts)
    rows.sort(key=lambda r: (r["ticker"], r["measure"], r["period_end"], r["tag"], r["known_on"]))
    return rows


def _revisions(ticker: str, measure: str, tag: str, facts: list[dict]) -> list[dict]:
    """Repeats of the same number are dropped. A different number is a new revision."""
    seen: dict[tuple, list[dict]] = {}
    good = [f for f in facts if f.get("form") in FORMS and f.get("filed") and f["end"] >= SINCE]
    for fact in sorted(good, key=lambda f: (f["filed"], f["accn"])):
        versions = seen.setdefault((fact.get("start"), fact["end"]), [])
        if versions and versions[-1]["usd"] == fact["val"]:
            continue
        accession = fact["accn"].replace("-", "")
        cik = CIKS[ticker]
        versions.append(
            {
                "ticker": ticker,
                "cik": cik,
                "measure": measure,
                "tag": tag,
                "period_start": fact.get("start"),
                "period_end": fact["end"],
                "usd": int(fact["val"]),
                "known_on": fact["filed"],
                "revision": len(versions),
                "form": fact["form"],
                "accession": fact["accn"],
                "url": f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{accession}/",
            }
        )
    return [row for versions in seen.values() for row in versions]
