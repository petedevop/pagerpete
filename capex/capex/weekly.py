"""The weekly report: compare today's tables with the state the last issue saved.

`build_issue` is pure: two states in, one issue out. The rest reads and writes files.
"""

from __future__ import annotations

import calendar as months
import csv
import hashlib
import json
import shutil
from datetime import date, timedelta
from pathlib import Path
from statistics import median

from capex.curated_load import CURATED, load_sites
from capex.epoch_map import epoch_to_sites, load_timelines
from capex.fetch.common import today_stamp
from capex.fetch.sec_xbrl import CIKS
from capex.fetch.tdlr import fingerprint
from capex.fetch.texas_exempt import parse as parse_register
from capex.resolve import merge_sites, troubled
from capex.tables import TABLES, _rows, _write_csv
from capex.texas import _building_id, is_code, read_filings

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT.parent / "content" / "weekly"

# The tables a state keeps. `documents` and `changes` are not news.
STATE_TABLES = (
    "campuses",
    "texas_filings",
    "texas_exemptions",
    "company_facts",
    "generators",
    "construction_spend",
)
TIMELINE = [
    ("site", "string", ""),
    ("date", "date", ""),
    ("it_mw", "number", ""),
    ("capex_usd_bn", "number", ""),
    ("buildings", "number", ""),
]
WATCH = [
    (name, "integer" if name in ("usd", "sqft") else "string", "")
    for name in "number registered project building owner city county usd sqft scope url".split()
]
SOURCES = [
    ("epoch", "Epoch AI Frontier Data Centers", "https://epoch.ai/data/data-centers"),
    ("eia860m", "EIA-860M generator list", "https://www.eia.gov/electricity/data/eia860m/"),
    ("census_c30", "Census construction spending", "https://www.census.gov/construction/c30/"),
    ("sec_xbrl", "SEC company facts", "https://www.sec.gov/edgar/sec-api-documentation"),
    ("tdlr", "Texas building filings", "https://www.tdlr.texas.gov/TABS/Search"),
    (
        "texas_exempt",
        "Texas data centre tax register",
        "https://comptroller.texas.gov/taxes/data-centers/data-center-lists.php",
    ),
]
WATCH_USD = 100_000_000
NEAR_KM = 50


def _pair(now, prev) -> dict:
    return {"now": now, "prev": prev}


def _date(text: str) -> date:
    return date.fromisoformat(text)


# --- what one state adds up to ---


def _good_usd(rows: list[dict]) -> int:
    """The same rule as the case study page (ledger.py): a cost that can't be right is left out."""
    return sum(r["usd"] or 0 for r in rows if not r.get("cost_problem"))


def totals(tables: dict, flags: dict) -> dict:
    campuses, texas = tables["campuses"], tables["texas_filings"]
    spend = max(tables["construction_spend"], key=lambda r: r["month"], default=None)
    flagged = [
        c for c in campuses if troubled({"flags": [{"kind": k} for k in flags.get(c["id"], [])]})
    ]
    return {
        "campuses": len(campuses),
        "mw_operating": sum(c["mw_operating"] or 0 for c in campuses),
        "mw_planned": sum(c["mw_planned"] or 0 for c in campuses),
        "capex_usd_bn": round(sum(c["capex_usd_bn"] or 0 for c in campuses), 2),
        "flagged_mw": sum(c["mw_planned"] or 0 for c in flagged),
        "texas_filings": len(texas),
        "texas_usd_bn": round(_good_usd(texas) / 1e9, 1),
        "register": len(tables["texas_exemptions"]),
        "construction_usd_bn": spend["usd_bn"] if spend else None,
        "month": spend["month"] if spend else None,
    }


def _totals_pairs(prev: dict, now: dict) -> dict:
    out = {k: _pair(now[k], prev[k]) for k in now if k != "month"}
    out["construction_usd_bn"] |= {"month": now["month"], "prev_month": prev["month"]}
    return out


# --- diffs ---


def _by(rows: list[dict], *keys: str) -> dict:
    return {tuple(r[k] for k in keys): r for r in rows}


def _campuses(prev: dict, now: dict) -> dict:
    old = _by(prev["tables"]["campuses"], "id")
    new = _by(now["tables"]["campuses"], "id")
    added = [new[k] for k in sorted(new.keys() - old.keys())]
    changed = []
    for key in sorted(new.keys() & old.keys()):
        a, b = old[key], new[key]
        flags = _pair(now["flags"].get(b["id"], []), prev["flags"].get(a["id"], []))
        fields = ("status", "mw_operating", "mw_planned", "capex_usd_bn")
        if all(a[f] == b[f] for f in fields) and flags["now"] == flags["prev"]:
            continue
        # Epoch forecasts each building. A forecast date passing is not a new fact.
        reached = a["mw_operating"] != b["mw_operating"] and any(
            t["site"] == b["id"]
            and prev["id"] < t["date"] <= now["id"]
            and t["buildings"]
            and int(t["it_mw"] or 0) == b["mw_operating"]
            for t in prev["timelines"]
        )
        changed.append(
            {"id": b["id"], "name": b["name"], "state": b["state"], "tickers": b["tickers"]}
            | {f: _pair(b[f], a[f]) for f in fields}
            | {
                "flags": flags,
                "basis": "estimate_reached" if reached else "new_information",
                "url": b["url"],
            }
        )
    keep = "id name state operator tickers status mw_planned mw_operating first_power url".split()
    return {
        "added": [{k: c[k] for k in keep} for c in added],
        "removed": [
            {k: old[key][k] for k in ("id", "name", "state")}
            for key in sorted(old.keys() - new.keys())
        ],
        "changed": changed,
    }


def watch_list(read: list[dict], known: set[str], since: str) -> list[dict]:
    """Big new buildings that look like a data centre and can't be proved one. Never totalled.
    `since` is included: filings can arrive later on the day of the last issue."""
    rows = [
        {name: rec.get(name) for name, _, _ in WATCH}
        for rec in read
        if rec["number"] not in known
        and (rec["registered"] or "") >= since
        and rec["work"] == "New Construction"
        and (rec["usd"] or 0) >= WATCH_USD
        and (rec["project"].startswith("Project ") or is_code(_building_id(rec)))
    ]
    return sorted(rows, key=lambda r: (r["registered"], r["number"]), reverse=True)


def weeks(rows: list[dict], cut: str) -> list[dict]:
    """The 52 weeks, Monday first, ending with the week of the cut."""
    day = _date(cut)
    last = day - timedelta(days=day.weekday())
    out = []
    for back in range(51, -1, -1):
        start = last - timedelta(weeks=back)
        end = start + timedelta(days=7)
        inside = [r for r in rows if r["registered"] and start <= _date(r["registered"]) < end]
        out.append({"start": start.isoformat(), "count": len(inside), "usd": _good_usd(inside)})
    return out


def _texas(prev: dict, now: dict) -> dict:
    old = _by(prev["tables"]["texas_filings"], "number")
    rows = now["tables"]["texas_filings"]
    new = [
        {**r, "late": (r["registered"] or "") < prev["id"]}
        for r in rows
        if (r["number"],) not in old
    ]
    revised = [
        {k: r[k] for k in ("number", "project", "city")}
        | {"field": f, "prev": old[(r["number"],)].get(f), "next": r.get(f), "url": r["url"]}
        for r in rows
        if (r["number"],) in old
        for f in ("usd", "sqft", "finish", "occupant", "status")
        if old[(r["number"],)].get(f) != r.get(f)
    ]
    all_weeks = weeks(rows, now["id"])
    complete = all_weeks[:-1]
    return {
        "new": sorted(new, key=lambda r: (r["registered"] or "", r["number"]), reverse=True),
        "revised": revised,
        "watch": watch_list(
            now["filings_read"],
            {r["number"] for r in rows + prev["watch"]},
            prev["id"],
        ),
        "weeks": all_weeks,
        "median_week": {
            "count": median(w["count"] for w in complete),
            "usd": round(median(w["usd"] for w in complete)),
        },
    }


def _register(prev: dict, now: dict) -> dict:
    old = _by(prev["tables"]["texas_exemptions"], "registration", "name")
    new = _by(now["tables"]["texas_exemptions"], "registration", "name")
    keep = "registration name effective large_project owners occupants operators".split()
    order = lambda k: (str(k[0]), k[1])  # noqa: E731
    return {
        "new": [
            {f: new[k].get(f) for f in keep} for k in sorted(new.keys() - old.keys(), key=order)
        ],
        "removed": [
            {f: old[k].get(f) for f in keep} for k in sorted(old.keys() - new.keys(), key=order)
        ],
        "changed": [
            {"registration": k[0], "name": k[1], "field": f, "prev": old[k][f], "next": new[k][f]}
            for k in sorted(new.keys() & old.keys(), key=order)
            for f in ("owners", "occupants", "operators")
            if old[k][f] != new[k][f]
        ],
    }


def _sec(prev: dict, now: dict) -> dict:
    facts = now["tables"]["company_facts"]
    seen = {r["accession"] for r in prev["tables"]["company_facts"]}
    filings: dict[str, dict] = {}
    for r in facts:
        if r["accession"] in seen:
            continue
        row = filings.setdefault(
            r["accession"],
            {k: r[k] for k in ("ticker", "form", "accession", "known_on", "url")} | {"facts": 0},
        )
        row["facts"] += 1
    key = ("ticker", "measure", "tag", "period_start", "period_end")
    was = _by(prev["tables"]["company_facts"], *key, "revision")
    every = _by(facts, *key, "revision")
    restated = [
        {k: r[k] for k in ("ticker", "measure", "period_start", "period_end")}
        | {
            "usd": _pair(r["usd"], every.get((*k[:-1], k[-1] - 1), {}).get("usd")),
            "known_on": r["known_on"],
            "url": r["url"],
        }
        for k, r in every.items()
        if k[-1] > 0 and k not in was
    ]
    return {
        "filings": sorted(
            filings.values(), key=lambda f: (f["known_on"], f["ticker"]), reverse=True
        ),
        "restated": restated,
    }


def _power(prev: dict, now: dict) -> dict:
    """Compared across every plant, then cut to those near a campus. So a new campus, which moves
    plants into range, is not power news."""
    old = _by(prev["tables"]["generators"], "plant_id", "generator_id")
    new = _by(now["tables"]["generators"], "plant_id", "generator_id")
    names = {c["id"]: c["name"] for c in now["tables"]["campuses"]}

    def near(row: dict) -> bool:
        return row["km_to_site"] is not None and row["km_to_site"] <= NEAR_KM

    def show(row: dict, a: dict | None, b: dict | None) -> dict:
        return (
            {k: row[k] for k in ("plant", "owner", "state", "technology")}
            | {f: _pair((b or {}).get(f), (a or {}).get(f)) for f in ("mw", "status", "online")}
            | {k: row[k] for k in ("km_to_site", "nearest_site")}
            | {"site_name": names.get(row["nearest_site"])}
        )

    return {
        "changed": [
            show(b, old[k], b)
            for k, b in new.items()
            if k in old
            and near(b)
            and any(old[k][f] != b[f] for f in ("mw", "status_code", "online"))
        ],
        "added": [show(b, None, b) for k, b in new.items() if k not in old and near(b)],
        "removed": [show(a, a, None) for k, a in old.items() if k not in new and near(a)],
    }


def _quarter(rows: list[dict], end: date) -> dict | None:
    """The quarter ending within ten days of `end`."""
    near = [r for r in rows if abs((_date(r["period_end"]) - end).days) <= 10]
    return min(near, key=lambda r: abs((_date(r["period_end"]) - end).days), default=None)


def _by_ticker(capex: list[dict]) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for row in capex:
        out.setdefault(row["ticker"], []).append(row)
    return out


def _companies(prev: dict, now: dict) -> list[dict]:
    quarters = _by_ticker(now["capex"])
    sides = [s["tables"]["campuses"] for s in (now, prev)]
    tickers = {t for side in sides for c in side for t in c["tickers"]} | quarters.keys()
    out = []
    for ticker in sorted(tickers):
        mine = [[c for c in side if ticker in c["tickers"]] for side in sides]
        capex = None
        if rows := quarters.get(ticker):
            last = max(rows, key=lambda r: r["period_end"])
            end = _date(last["period_end"])
            before = _quarter(rows, end - timedelta(days=91))
            year = _quarter(rows, end - timedelta(days=365))
            capex = {
                "period_end": last["period_end"],
                "usd_bn": last["usd_bn"],
                "prev_quarter_bn": before and before["usd_bn"],
                "year_ago_bn": year and year["usd_bn"],
                "known_on": last["filed"],
            }
        out.append(
            {"ticker": ticker, "campuses": len(mine[0])}
            | {
                f: _pair(*(sum(c[f] or 0 for c in side) for side in mine))
                for f in ("mw_operating", "mw_planned")
            }
            | {"capex": capex}
        )
    return out


def calendar(official: list[dict], capex: list[dict], cut: str) -> list[dict]:
    """The next 45 days. A company date is a guess: a year after it filed the same quarter."""
    start = _date(cut)
    end = start + timedelta(days=45)
    out = [
        {"date": str(e["date"]), "what": e["what"], "url": e["url"], "kind": "official"}
        for e in official
    ]
    for ticker, rows in sorted(_by_ticker(capex).items()):
        last = _date(max(r["period_end"] for r in rows))
        year, month = divmod(last.year * 12 + last.month - 1 + 3, 12)
        quarter = date(year, month + 1, months.monthrange(year, month + 1)[1])
        if same := _quarter(rows, quarter - timedelta(days=365)):
            out.append(
                {
                    "date": (_date(same["filed"]) + timedelta(days=364)).isoformat(),
                    "what": f"{ticker} filing for the quarter to {quarter.day} {quarter:%b %Y}",
                    "url": "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany"
                    f"&CIK={CIKS[ticker]}",
                    "kind": "expected",
                }
            )
    inside = [e for e in out if start < _date(e["date"]) <= end]
    return sorted(inside, key=lambda e: (e["date"], e["what"]))


def _sources(prev: dict, now: dict) -> list[dict]:
    return [
        {
            "id": key,
            "name": name,
            "url": url,
            "checked": now["checked"].get(key),
            "changed": now["hashes"].get(key) != prev["hashes"].get(key),
            "failed": key in now["failed"],
        }
        for key, name, url in SOURCES
    ]


def build_issue(
    prev: dict, now: dict, *, number: int, notes: dict | None = None, events: list | None = None
) -> dict:
    note = (notes or {}).get(now["id"]) or {}
    return {
        "schema": 1,
        "id": now["id"],
        "number": number,
        "previous": prev["id"],
        "cut_at": now["cut_at"],
        "headline": note.get("headline"),
        "note": note.get("note"),
        "sources": _sources(prev, now),
        "totals": _totals_pairs(prev["totals"], now["totals"]),
        "campuses": _campuses(prev, now),
        "texas": _texas(prev, now),
        "register": _register(prev, now),
        "sec": _sec(prev, now),
        "power": _power(prev, now),
        "companies": _companies(prev, now),
        "calendar": calendar(events or [], now["capex"], now["id"]),
    }


# --- files ---


def _value(text: str, kind: str):
    if kind == "list":
        return text.split("; ") if text else []
    if text == "":
        return None
    if kind == "boolean":
        return text == "true"
    return {"integer": int, "number": float}.get(kind, str)(text)


def read_csv(path: Path, columns: list) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as f:
        return [
            {name: _value(row[name], kind) for name, kind, _ in columns}
            for row in csv.DictReader(f)
        ]


def _read_tables(folder: Path) -> dict:
    return {n: read_csv(folder / f"{n}.csv", TABLES[n]["columns"]) for n in STATE_TABLES}


def save_state(content: Path, state: dict) -> None:
    folder = content / "state" / state["id"]
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    for name in STATE_TABLES:
        _write_csv(
            folder / f"{name}.csv", TABLES[name]["columns"], _rows(name, state["tables"][name])
        )
    for name, columns, rows in (
        ("timelines", TIMELINE, state["timelines"]),
        ("watch", WATCH, state["watch"]),
    ):
        cells = [[row.get(c) for c, _, _ in columns] for row in rows]
        _write_csv(folder / f"{name}.csv", columns, cells)
    meta = {k: state[k] for k in ("id", "cut_at", "hashes", "totals", "flags")}
    _write_json(folder / "meta.json", meta)


def load_saved(content: Path, state_id: str) -> dict:
    folder = content / "state" / state_id
    return json.loads((folder / "meta.json").read_text(encoding="utf-8")) | {
        "tables": _read_tables(folder),
        "timelines": read_csv(folder / "timelines.csv", TIMELINE),
        "watch": read_csv(folder / "watch.csv", WATCH),
    }


def _write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def _cache_dir(raw: Path, source: str, pattern: str, day: str) -> Path | None:
    """The newest download on or before `day`."""
    found = [d for d in (raw / source).glob("*") if d.name <= day and any(d.glob(pattern))]
    return max(found, default=None, key=lambda d: d.name)


def _digest(*parts: bytes) -> str:
    return hashlib.sha256(b"".join(parts)).hexdigest()[:16]


def source_hashes(raw: Path, day: str) -> tuple[dict, dict]:
    """A hash of what each source said, and the day it was downloaded."""
    hashes, checked = {}, {}
    for source, names in (
        ("epoch", ("data_centers.csv", "data_center_timelines.csv")),
        ("eia860m", ("eia860m.xlsx",)),
        ("census_c30", ("privsatime.xlsx",)),
        ("tdlr", ("filings.json",)),
        ("texas_exempt", ("list.html",)),
    ):
        folder = _cache_dir(raw, source, names[0], day)
        if not folder:
            continue
        checked[source] = folder.name
        if source == "tdlr":
            # The file also records when and where each page was saved, which is not news.
            filings = json.loads((folder / names[0]).read_text(encoding="utf-8"))["filings"]
            said = sorted((f["number"], fingerprint(f["row"])) for f in filings)
            hashes[source] = _digest(json.dumps(said).encode())
        elif source == "texas_exempt":
            rows = parse_register((folder / names[0]).read_text(encoding="utf-8"))
            hashes[source] = _digest(json.dumps(rows, sort_keys=True).encode())
        else:
            hashes[source] = _digest(*((folder / n).read_bytes() for n in names))
    newest = {
        p.stem: p
        for p in sorted((raw / "sec_xbrl").glob("*/*.json"))
        if p.stem in CIKS and p.parent.name <= day
    }
    if newest:
        checked["sec_xbrl"] = max(p.parent.name for p in newest.values())
        hashes["sec_xbrl"] = _digest(*(newest[t].read_bytes() for t in sorted(newest)))
    return hashes, checked


def failed_sources(raw: Path) -> list[str]:
    path = raw / "fetch-status.json"
    if not path.is_file():
        return []
    return [k for k, v in json.loads(path.read_text(encoding="utf-8")).items() if not v["ok"]]


def read_timelines(epoch_dir: Path, day: str) -> list[dict]:
    """Every timeline row under our campus id, mapped the way the build maps them."""
    csv_path, path = epoch_dir / "data_centers.csv", epoch_dir / "data_center_timelines.csv"
    sites = epoch_to_sites(csv_path, path, run_date=day)
    for site in sites:
        site["epoch_name"] = site["name"]
    merged, _ = merge_sites(sites, load_sites())
    ids = {s["epoch_name"]: s["id"] for s in merged if "epoch_name" in s}
    return [
        {
            "site": ids[name],
            "date": row["Date"][:10],
            "it_mw": float(row.get("IT power (MW)") or 0),
            "capex_usd_bn": float(row.get("Total capital cost (2025 USD billions)") or 0),
            "buildings": float(row.get("Buildings operational") or 0),
        }
        for name, rows in sorted(load_timelines(path).items())
        if name in ids
        for row in rows
    ]


def load_current(data: Path, raw: Path, state_id: str) -> dict:
    """What a build wrote (`capex-map.json` and tables), with the raw files behind it."""
    payload = json.loads((data / "capex-map.json").read_text(encoding="utf-8"))
    tables = _read_tables(data / "tables")
    flags = {
        s["id"]: sorted({f["kind"] for f in s["flags"]}) for s in payload["sites"] if s.get("flags")
    }
    hashes, checked = source_hashes(raw, state_id)
    epoch = _cache_dir(raw, "epoch", "data_centers.csv", state_id)
    tdlr = _cache_dir(raw, "tdlr", "filings.json", state_id)
    return {
        "id": state_id,
        "cut_at": payload["generated_at"],
        "hashes": hashes,
        "checked": checked,
        "failed": failed_sources(raw),
        "flags": flags,
        "tables": tables,
        "totals": totals(tables, flags),
        "timelines": read_timelines(epoch, state_id) if epoch else [],
        "watch": [],
        "filings_read": read_filings(json.loads((tdlr / "filings.json").read_text("utf-8")))
        if tdlr
        else [],
        "capex": payload["capex"],
    }


def _curated(name: str):
    import yaml

    return yaml.safe_load((CURATED / name).read_text(encoding="utf-8"))


def cut(content: Path, now: dict) -> dict:
    """Write the issue and save its state. The same id gives the same issue."""
    states = sorted(p.name for p in (content / "state").glob("*") if p.is_dir())
    issues = sorted(p.stem for p in (content / "issues").glob("*.json"))
    if any(i > now["id"] for i in states + issues):
        raise SystemExit(f"weekly: a newer issue than {now['id']} exists, so it is frozen")
    before = [s for s in states if s < now["id"]]
    if not before:
        raise SystemExit("weekly: no earlier state to compare with: seed one first")
    issue = build_issue(
        load_saved(content, before[-1]),
        now,
        number=1 + sum(i < now["id"] for i in issues),
        notes=_curated("weekly_notes.yaml"),
        events=_curated("calendar.yaml"),
    )
    _write_json(content / "issues" / f"{now['id']}.json", issue)
    save_state(content, {**now, "watch": issue["texas"]["watch"]})
    for old in sorted((content / "state").iterdir())[:-2]:
        shutil.rmtree(old)
    return issue


def run(state_id: str | None, seed_from: str | None, seed_id: str | None) -> None:
    raw = ROOT / "data" / "raw"
    if seed_from or seed_id:
        if not (seed_from and seed_id):
            raise SystemExit("weekly: --seed-from and --seed-id go together")
        save_state(CONTENT, load_current(Path(seed_from), raw, seed_id))
        print(f"weekly: saved state {seed_id}")
        if not state_id:
            return
    state_id = state_id or today_stamp()
    issue = cut(CONTENT, load_current(ROOT / "site-data", raw, state_id))
    print(f"weekly: issue {issue['number']} ({issue['id']}), compared with {issue['previous']}")
