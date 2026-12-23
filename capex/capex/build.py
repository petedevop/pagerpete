from __future__ import annotations

import csv
import json
import subprocess
from collections import Counter
from datetime import UTC, date, datetime
from pathlib import Path

from capex.aqueduct_join import attach_water_stress
from capex.capex_scope import infer_capex_scope
from capex.context_build import epoch_world_cards, merge_context
from capex.curated_load import (
    load_context,
    load_evidence_review,
    load_flags,
    load_nuclear,
    load_sites,
    load_source_register,
    load_texas_sites,
    load_ticker_power,
    load_tickers,
)
from capex.eia_parse import parse_generators, planned_generators
from capex.epoch_map import epoch_to_sites
from capex.evidence import build_evidence, read_pages
from capex.fetch.census_c30 import load_construction_spend
from capex.fetch.common import latest_cached_file
from capex.fetch.pages import load_log
from capex.fetch.tdlr import load_filings
from capex.fetch.texas_exempt import load as load_exemptions
from capex.filings_pit import company_facts
from capex.ledger import build_ledger, crawl_rows
from capex.operators import infer_operator
from capex.outputs import write_csv, write_dictionary, write_summary
from capex.quant_estate import build_quant_estate
from capex.resolve import apply_flags, iter_changes, merge_sites, tickers_for_site
from capex.sec_load import load_sec_capex_quarters
from capex.source_norm import normalize_site_sources, primary_source_url
from capex.tables import write_tables
from capex.texas import clean as clean_texas
from capex.validate import validate_payload

ROOT = Path(__file__).resolve().parents[1]
SITE_DATA = ROOT / "site-data"
NOTES = ROOT / "NOTES.md"


def _previous_map() -> dict | None:
    try:
        raw_prev = subprocess.check_output(
            ["git", "show", "HEAD:content/capex/capex-map.json"],
            cwd=ROOT.parent,
            stderr=subprocess.DEVNULL,
        )
        return json.loads(raw_prev.decode("utf-8"))
    except (subprocess.CalledProcessError, FileNotFoundError, json.JSONDecodeError, OSError):
        pass
    for path in (
        ROOT / "site-data" / "capex-map.json.prev",
        ROOT.parent / "content" / "capex" / "capex-map.json",
    ):
        if path.is_file():
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                continue
    try:
        raw = subprocess.check_output(
            ["git", "show", "HEAD:capex/site-data/capex-map.json"],
            cwd=ROOT.parent,
            stderr=subprocess.DEVNULL,
        )
        return json.loads(raw)
    except (subprocess.CalledProcessError, FileNotFoundError, json.JSONDecodeError):
        return None


def _as_of(payload_parts: list) -> str:
    dates: list[str] = []
    for part in payload_parts:
        if isinstance(part, list):
            for row in part:
                if isinstance(row, dict):
                    for k in ("date", "retrieved", "filed", "as_of", "month"):
                        v = row.get(k)
                        if v and isinstance(v, str) and len(v) >= 7:
                            dates.append(v[:10])
    return max(dates) if dates else date.today().isoformat()


def _cache_date(source: str, default: str) -> str:
    """Day a source was really downloaded (its newest cache folder), not the day of the build."""
    base = ROOT / "data" / "raw" / source
    days = [d.name for d in base.glob("*") if d.is_dir() and not (d / "SKIPPED").exists()]
    return max(days, default=default)


def run_build() -> Path:
    run_date = date.today().isoformat()
    now = datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")

    epoch_csv = latest_cached_file("epoch", "data_centers.csv")
    if not epoch_csv:
        raise SystemExit("No Epoch cache — run: python -m capex fetch --only epoch")
    tl_csv = epoch_csv.parent / "data_center_timelines.csv"

    epoch_sites = epoch_to_sites(epoch_csv, tl_csv, run_date=epoch_csv.parent.name)
    curated = load_sites()
    sites, merge_log = merge_sites(epoch_sites, curated)

    flags_by_site, extra_events = load_flags()
    apply_flags(sites, flags_by_site)

    pages = read_pages(load_log())
    dead = {p["url"] for p in pages if p["outcome"] == "gone"}
    for site in sites:
        infer_operator(site)
        site["sources"] = [u for u in site.get("sources") or [] if u not in dead]
        site["sources"] = normalize_site_sources(site.get("sources") or [])
        site.setdefault("tenants", [])
        site.setdefault("tickers", [])
        site.setdefault("flags", [])
        site.setdefault("power", ["grid"])
        site.setdefault("financing", ["unknown"])
        site.setdefault("water_stress", None)
        site.setdefault("mw_operating", None)
        site.setdefault("mw_planned", None)
        site.setdefault("mw_basis", site.get("mw_basis"))
        site.setdefault("capex_scope", infer_capex_scope(site))
        site.setdefault("capex_usd_bn", None)
        site.setdefault("first_power", None)
        site.setdefault("announced", None)

    ticker_map = load_tickers()
    for site in sites:
        site["tickers"] = tickers_for_site(site, ticker_map)
    aqueduct_dir = ROOT / "data" / "raw" / "aqueduct" / run_date
    if not aqueduct_dir.is_dir():
        ad = latest_cached_file("aqueduct", "SKIPPED")
        aqueduct_dir = ad.parent if ad else ROOT / "data" / "raw" / "aqueduct"
        for d in (ROOT / "data" / "raw" / "aqueduct").glob("*"):
            if d.is_dir():
                aqueduct_dir = d
                break
    attach_water_stress(sites, aqueduct_dir)

    eia_x = latest_cached_file("eia860m", "*.xlsx")
    generators = []
    eia_counts: Counter = Counter()
    if eia_x:
        generators = parse_generators(eia_x, sites, ticker_map, eia_counts)

    c30_file = latest_cached_file("census_c30", "privsatime.xlsx")
    construction_spend = load_construction_spend(c30_file.parent) if c30_file else []

    capex_rows = load_sec_capex_quarters(ROOT / "data" / "raw" / "sec_xbrl")

    eia_retrieved = eia_x.parent.name if eia_x else run_date
    context = merge_context(
        load_context() + epoch_world_cards(epoch_csv),
        construction_spend=construction_spend,
        generators=generators,
        eia_retrieved=eia_retrieved,
    )

    prev = _previous_map()
    old_by_id = {s["id"]: s for s in (prev or {}).get("sites", [])}
    for site in sites:
        if site["id"] in old_by_id:
            site["first_seen"] = old_by_id[site["id"]].get("first_seen") or run_date
        else:
            site["first_seen"] = run_date

    sites.sort(key=lambda s: (s["state"], s["id"]))
    new_by_id = {s["id"]: s for s in sites}
    # The history grows: newest first, on top of everything already published.
    changes = [
        *(iter_changes(old_by_id, new_by_id, as_of=run_date, generated_at=now) if prev else []),
        *(prev or {}).get("changes", []),
    ]

    sources = [
        {
            "id": "epoch",
            "name": "Epoch AI Frontier Data Centers",
            "url": "https://epoch.ai/data/data-centers",
            "licence": "CC-BY 4.0",
            "retrieved": epoch_csv.parent.name,
        },
    ]
    if eia_x:
        sources.append(
            {
                "id": "eia860m",
                "name": "EIA-860M Preliminary Monthly Electric Generator Inventory",
                "url": "https://www.eia.gov/electricity/data/eia860m/",
                "licence": "public domain",
                "retrieved": eia_x.parent.name,
            }
        )
    if construction_spend:
        sources.append(
            {
                "id": "census_c30",
                "name": "Census C30 Private Construction Spending (privsatime.xlsx)",
                "url": "https://www.census.gov/construction/c30/xlsx/privsatime.xlsx",
                "licence": "public domain",
                "retrieved": c30_file.parent.name,
            }
        )
    if capex_rows:
        sources.append(
            {
                "id": "sec_xbrl",
                "name": "SEC XBRL company facts API",
                "url": "https://www.sec.gov/edgar/sec-api-documentation",
                "licence": "public domain",
                "retrieved": _cache_date("sec_xbrl", run_date),
            }
        )
    if any(s.get("water_stress") for s in sites):
        sources.append(
            {
                "id": "wri_aqueduct40",
                "name": "WRI Aqueduct 4.0 baseline water stress",
                "url": "https://www.wri.org/data/aqueduct-global-maps-40-data",
                "licence": "CC-BY 4.0",
                "retrieved": _cache_date("aqueduct", run_date),
            }
        )

    payload = {
        "schema": 2,
        "generated_at": now,
        "as_of": _as_of([sites, construction_spend, capex_rows, context]),
        "sources": sources,
        "sites": sites,
        "events": extra_events,
        "changes": changes,
        "generators": generators,
        "nuclear_deals": load_nuclear(),
        "ticker_power": load_ticker_power(),
        "context": context,
        "construction_spend": construction_spend,
        "capex": sorted(capex_rows, key=lambda r: (r["ticker"], r["period_end"]), reverse=True),
    }
    payload["quant_estate"] = build_quant_estate(payload)

    validate_payload(payload)

    SITE_DATA.mkdir(parents=True, exist_ok=True)
    out = SITE_DATA / "capex-map.json"
    out.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    write_csv(SITE_DATA / "capex-sites.csv", sites, payload["as_of"])
    write_dictionary(SITE_DATA / "DATA-DICTIONARY.md")
    write_summary(SITE_DATA / "summary.md", payload)

    if pages:
        with epoch_csv.open(encoding="utf-8", newline="") as f:
            epoch_rows = list(csv.DictReader(f))
        evidence = build_evidence(epoch_rows, pages, sites, load_evidence_review())
        register, _ = load_exemptions()
        texas = clean_texas(
            load_filings() or {"date": None, "nets": [], "filings": []},
            epoch_rows,
            {s["name"]: s["id"] for s in sites},
            register,
            load_texas_sites(),
        )
        facts = company_facts(ROOT / "data" / "raw" / "sec_xbrl")
        planned = planned_generators(eia_x, sites)
        rows_in = eia_counts["rows_in"]
        nuclear = sum(g["status"] == "operating" for g in generators)
        ledger = build_ledger(
            payload,
            epoch_csv=epoch_csv,
            census_xlsx=c30_file,
            sec_dir=ROOT / "data" / "raw" / "sec_xbrl",
            eia_feed={
                "id": "eia860m",
                "name": "EIA-860M generator list",
                "format": "Excel, two sheets",
                "rows_in": rows_in,
                "rows_out": len(planned) + nuclear,
                "dropped": {"already running, nuclear aside": rows_in - len(planned) - nuclear},
                "bytes": eia_x.stat().st_size,
            },
            pages=pages,
            evidence=evidence,
            facts=len(facts),
            texas=texas,
            exemptions=len(register),
            merges=len(merge_log),
        )
        ledger_out = SITE_DATA / "pipeline.json"
        ledger_out.write_text(
            json.dumps(ledger, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
        )
        print(f"wrote {ledger_out} ({ledger_out.stat().st_size} bytes)")
        write_tables(
            SITE_DATA / "tables",
            {
                "campuses": [{**s, "url": primary_source_url(s["sources"])} for s in sites],
                "texas_filings": texas["rows"],
                "texas_exemptions": register,
                "generators": planned,
                "company_facts": facts,
                "construction_spend": payload["construction_spend"],
                "documents": crawl_rows(pages),
                "changes": payload["changes"],
            },
            load_source_register(),
            payload["as_of"],
        )
    _append_notes(merge_log)
    print(f"wrote {out} ({out.stat().st_size} bytes)")
    return out


def _append_notes(merge_log: list[str]) -> None:
    block = "\n".join(["", "## Build merge log (auto)", *merge_log, ""])
    if NOTES.is_file():
        text = NOTES.read_text(encoding="utf-8")
        if "## Build merge log (auto)" in text:
            text = text.split("## Build merge log (auto)")[0].rstrip()
        NOTES.write_text(text + block + "\n", encoding="utf-8")
    else:
        NOTES.write_text("# Capex pipeline notes\n" + block, encoding="utf-8")
