"""What one run did, counted as it happened: rows in, rows dropped and why, checks passed.

Written to pipeline.json beside the map, and shown on the case study page. Nothing here is typed
in by hand, so if a number looks wrong on the page the pipeline is wrong.
"""

from __future__ import annotations

import csv
import hashlib
import json
from collections import Counter
from pathlib import Path

from capex.epoch_map import locate, state_from_address
from capex.fetch.census_c30 import load_construction_spend
from capex.fetch.sec_xbrl import CIKS
from capex.filings_pit import MEASURES
from capex.geo import haversine_km, override_by_name
from capex.texas import floor_area

SKIP_ORDER = [
    "read",
    "no_text",
    "scan",
    "refused",
    "robots",
    "gone",
    "unreachable",
    "too_big",
    "viewer",
    "paywall",
    "social",
    "contact",
]


def _file(path: Path) -> dict:
    raw = path.read_bytes()
    return {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}


def run_checks(payload: dict) -> list[dict]:
    """Assertions over the finished rows. Each covers every row, or stops the run."""
    sites = payload["sites"]
    points = {s["id"]: (s["lat"], s["lon"]) for s in sites}
    gens = [g for g in payload["generators"] if g["near_site"]]
    quarters = payload["capex"]
    months = payload["construction_spend"]
    rules = [
        ("Campus ids are unique", sites, lambda s: sum(x["id"] == s["id"] for x in sites) == 1),
        ("Every campus names its sources", sites, lambda s: len(s["sources"]) > 0),
        (
            "Live power is never above full build-out",
            sites,
            lambda s: (s["mw_operating"] or 0) <= (s["mw_planned"] or 0),
        ),
        (
            "Status agrees with live power",
            sites,
            lambda s: (s["status"] == "operating") == bool(s["mw_operating"]),
        ),
        (
            "Money is only counted where power is live",
            sites,
            lambda s: not s["capex_usd_bn"] or bool(s["mw_operating"]),
        ),
        (
            "Plants marked as nearby are within 50 km",
            gens,
            lambda g: haversine_km(g["lat"], g["lon"], *points[g["near_site"]]) <= 50.5,
        ),
        (
            "One row per company and quarter",
            quarters,
            lambda q: sum(
                (x["ticker"], x["period_end"]) == (q["ticker"], q["period_end"]) for x in quarters
            )
            == 1,
        ),
        (
            "A quarter is never known before it ends",
            quarters,
            lambda q: q["filed"] > q["period_end"],
        ),
        ("Census months are positive", months, lambda m: m["usd_bn"] > 0),
    ]
    out = []
    for name, rows, test in rules:
        bad = [r for r in rows if not test(r)]
        if bad:
            raise SystemExit(f"check failed: {name}: {len(bad)} rows, first {bad[0]}")
        out.append({"check": name, "rows": len(rows)})
    return out


def _epoch_feed(path: Path) -> tuple[dict, dict]:
    with path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    us = [r for r in rows if r["Country"] == "United States"]
    placed = Counter()
    for row in us:
        if override_by_name(row["Name"]):
            placed["by_hand"] += 1
        else:
            locate(row["Name"], row["Address"])
            placed["from_address"] += 1
    odd = sum(1 for r in us if not state_from_address(r["Address"] or ""))
    clean = {
        "placed": dict(placed),
        "no_state_in_address": odd,
        "blank_address": sum(1 for r in us if not (r["Address"] or "").strip()),
        "blank_owner": sum(1 for r in us if not (r["Owner"] or "").strip()),
        "confidence_tags": sum(
            (r[c] or "").count("#") for r in us for c in ("Owner", "Users", "Project")
        ),
    }
    feed = {
        "id": "epoch",
        "name": "Epoch AI campus list",
        "format": "CSV in a ZIP",
        "rows_in": len(rows),
        "rows_out": len(us),
        "dropped": {"outside the US": len(rows) - len(us)},
        **_file(path),
    }
    return feed, clean


def _sec_feed(raw: Path, rows_out: int) -> dict:
    newest: dict[str, Path] = {p.stem: p for p in sorted(raw.glob("*/*.json")) if p.stem in CIKS}
    facts = 0
    tags = {tag for group in MEASURES.values() for tag in group}
    for path in newest.values():
        gaap = json.loads(path.read_text(encoding="utf-8")).get("facts", {}).get("us-gaap", {})
        facts += sum(len(gaap.get(c, {}).get("units", {}).get("USD", [])) for c in tags)
    return {
        "id": "sec_xbrl",
        "name": "SEC company facts",
        "format": f"JSON API, {len(newest)} companies",
        "rows_in": facts,
        "rows_out": rows_out,
        "dropped": {"before 2022, or a repeat of the same number": facts - rows_out},
        "bytes": sum(p.stat().st_size for p in newest.values()),
    }


def _census_feed(path: Path) -> dict:
    from openpyxl import load_workbook

    ws = load_workbook(path, read_only=True, data_only=True)["Private SA"]
    dated = sum(1 for r in ws.iter_rows(min_row=5, max_col=1, values_only=True) if r[0])
    kept = len(load_construction_spend(path.parent))
    return {
        "id": "census_c30",
        "name": "Census construction spending",
        "format": "Excel, one sheet",
        "rows_in": dated,
        "rows_out": kept,
        "dropped": {"before 2022, or a footnote": dated - kept},
        **_file(path),
    }


def _texas_feeds(texas: dict, exemptions: int) -> list[dict]:
    if not texas["rows"]:
        return []
    dropped = {
        "clearly something else, like a school or a road": texas["outcomes"].get("not_opened", 0),
        "no answer": texas["outcomes"].get("unreachable", 0),
        **texas["dropped"],
    }
    return [
        {
            "id": "tdlr",
            "name": "Texas building filings",
            "format": "JSON search, then a web page each",
            "rows_in": texas["found"],
            "rows_out": len(texas["rows"]),
            "dropped": {k: v for k, v in dropped.items() if v},
            "bytes": texas["bytes"],
        },
        {
            "id": "texas_exempt",
            "name": "Texas data centre tax register",
            "format": "Web page tables",
            "rows_in": exemptions,
            "rows_out": exemptions,
            "dropped": {},
            "bytes": texas["register_bytes"],
        },
    ]


def _texas_summary(texas: dict) -> dict:
    rows = texas["rows"]
    good = [r for r in rows if not r["cost_problem"]]
    return {
        "date": texas["date"],
        "searched": max((n["held"] for n in texas["nets"]), default=0),
        "filings": len(rows),
        "usd_bn": round(sum(r["usd"] for r in good) / 1e9, 1),
        "sqft_m": round(floor_area(good) / 1e6, 1),
        "costs_left_out": len(rows) - len(good),
        "not_in_name": sum(r["known_by"] != "name" for r in rows),
        "occupant_found": sum(bool(r["occupant"]) for r in rows),
        "on_a_campus": sum(bool(r["site"]) for r in rows),
        "campuses": len({r["site"] for r in rows if r["site"]}),
    }


def crawl_summary(pages: list[dict]) -> dict:
    got = [p for p in pages if p.get("sha256")]
    read = [p for p in pages if p["outcome"] == "read"]
    outcomes = Counter(p["outcome"] for p in pages)
    return {
        "cited": len(pages),
        "hosts": len({p["host"] for p in pages}),
        "outcomes": {k: outcomes[k] for k in SKIP_ORDER if outcomes[k]},
        "bytes": sum(p["bytes"] for p in got),
        "pdf": sum(p["kind"] == "pdf" for p in read),
        "html": sum(p["kind"] == "html" for p in read),
        "words": sum(len(p["text"].split()) for p in read),
        "dated": sum(bool(p["date"]) for p in read),
        "copies": sum(bool(p.get("same_as")) for p in read),
        "figures": {
            k: sum(len(p["figures"][k]) for p in read) for k in ("mw", "usd_m", "sqft")
        },
    }


def crawl_rows(pages: list[dict]) -> list[dict]:
    """The public crawl log: what was asked for, what came back, and a hash of the bytes.

    Social posts are listed by host only.
    """
    keep = ("url", "outcome", "status", "kind", "bytes", "fetched_at", "date")
    return [
        {k: p[k] for k in keep if p.get(k) is not None}
        | ({"url": p["host"]} if p["outcome"] == "social" else {})
        | ({"sha256": p["sha256"][:16]} if p.get("sha256") else {})
        | ({"figures": p["figures"]} if p.get("figures") else {})
        | {"campuses": p["campuses"]}
        for p in pages
    ]


def trace_site(name: str, epoch_csv: Path, payload: dict, evidence: dict) -> dict:
    """One campus from raw row to published row, for the page to show."""
    with epoch_csv.open(encoding="utf-8", newline="") as f:
        raw = next(r for r in csv.DictReader(f) if r["Name"] == name)
    site = next(s for s in payload["sites"] if s["name"] == name)
    return {
        "raw": {
            k: raw[k]
            for k in (
                "Name",
                "Owner",
                "Address",
                "Current power (MW)",
                "Current total capital cost (2025 USD billions)",
            )
        },
        "records": [r for r in evidence["records"] if r["site"] == site["id"]],
        "published": {
            k: site[k]
            for k in (
                "id",
                "operator",
                "state",
                "lat",
                "lon",
                "status",
                "mw_operating",
                "mw_planned",
                "capex_usd_bn",
            )
        },
    }


def build_ledger(
    payload: dict,
    *,
    epoch_csv: Path,
    census_xlsx: Path,
    sec_dir: Path,
    eia_feed: dict,
    pages: list[dict],
    evidence: dict,
    merges: int,
    facts: int,
    texas: dict,
    exemptions: int,
) -> dict:
    epoch, clean = _epoch_feed(epoch_csv)
    ev = evidence["sites"].values()
    sites = payload["sites"]
    return {
        "schema": 1,
        "as_of": payload["as_of"],
        "generated_at": payload["generated_at"],
        "feeds": [
            epoch,
            eia_feed,
            _census_feed(census_xlsx),
            _sec_feed(sec_dir, facts),
            *_texas_feeds(texas, exemptions),
        ],
        "crawl": crawl_summary(pages),
        "texas": _texas_summary(texas),
        "clean": clean,
        "match": {
            "tickers": sum(bool(s["tickers"]) for s in sites),
            "notes_joined": merges,
            "plants_near": sum(bool(g["near_site"]) for g in payload["generators"]),
        },
        "evidence": {
            "campuses": len(ev),
            "read": sum(e["read"] > 0 for e in ev),
            "matched": sum(e["matched"] > 0 for e in ev),
            "by_address": sum(e["best"] == "address" for e in ev),
            "proposed": sum(bool(e["agree"]) for e in ev),
            "accepted": sum(bool(e["agree"]) and e["agree"]["verdict"] == "accept" for e in ev),
            "rejected": sum(bool(e["agree"]) and e["agree"]["verdict"] == "reject" for e in ev),
        },
        "campuses": evidence["sites"],
        "trace": trace_site("Vantage TX1", epoch_csv, payload, evidence),
        "checks": run_checks(payload),
        "changes": len(payload["changes"]),
        "pages": crawl_rows(pages),
    }
