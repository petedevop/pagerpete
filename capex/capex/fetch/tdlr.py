"""Texas building registrations, from the state's public project search.

Every building over $50,000 in Texas is registered with the Department of Licensing and
Regulation before work starts. The big data centres rarely say so in the name ("Project Plaid"),
so three nets are cast: everything expensive, anything named like a data centre, and anything
owned by a company that builds them. One request at a time, with a pause between each.
"""

from __future__ import annotations

import json
import re
import time
from datetime import UTC, datetime
from pathlib import Path

import httpx

from capex.fetch.common import cache_dir, latest_cached_file, write_atomic
from capex.fetch.pages import MAX_PAUSE_S, RETRY_STATUS, USER_AGENT, robots_for

ROOT_URL = "https://www.tdlr.texas.gov"
SEARCH = f"{ROOT_URL}/TABS/Search/SearchProjects"
DETAIL = f"{ROOT_URL}/TABS/Search/Project/"
PAUSE_S = 1.5
PAGE = 100
SINCE = "01/01/2021"
COST_COLUMN = 9
# New construction and additions. The rest is refits, roads and heritage work.
WORK_TYPES = {9001, 9003}

# (name of the net, search fields, stop once filings cost less than this)
NETS: list[tuple[str, dict[str, str], float]] = [
    ("cost", {"RegistrationDateBegin": SINCE}, 100e6),
    *[
        ("name", {field: words}, 10e6)
        for field in ("ProjectName", "FacilityName")
        for words in ("data center", "datacenter", "data hall")
    ],
    *[
        ("owner", {"OwnerName": owner}, 10e6)
        for owner in (
            "Vantage",
            "Crusoe",
            "Galaxy",
            "QTS",
            "CyrusOne",
            "Compass Data",
            "Stream Data",
            "Microsoft",
            "Google",
            "Amazon Data",
            "Cipher",
            "Core Scientific",
            "Aligned",
            "Skybox",
            "DataBank",
            "EdgeConneX",
            "Digital Realty",
            "Sabey",
            "Lancium",
            "Rowan",
            "Fluidstack",
            "TeraWulf",
        )
    ],
]

# Names that settle it without opening the filing. Everything else gets read.
NOT_A_DATA_CENTRE = re.compile(
    r"\b(school|isd|elementary|middle|high|academy|college|university|campus dining|stadium|"
    r"hospital|medical|clinic|cancer|health|hotel|resort|casino|apartments?|residen\w+|housing|"
    r"condo\w*|tower|church|airport|terminal|concourse|highway|road|street|bridge|toll|transit|"
    r"rail|station|arena|ballpark|museum|library|jail|prison|courthouse|police|convention|"
    r"wastewater|water|sewer|park|zoo|bond|mall|retail|grocery|h-e-b|buc-ee'?s)\b",
    re.I,
)
LOOKS_LIKE_ONE = re.compile(r"data\s?(cent|hall)|\bdc\s?\d|hyperscale", re.I)


class Client:
    """One lane, a pause before every request, and a back-off when the server asks for it."""

    def __init__(self) -> None:
        self.http = httpx.Client(
            timeout=90.0, follow_redirects=True, headers={"User-Agent": USER_AGENT}
        )
        self.requests = 0

    def send(self, method: str, url: str, **kw) -> httpx.Response | None:
        for attempt in range(1, 4):
            time.sleep(PAUSE_S)
            self.requests += 1
            try:
                resp = self.http.request(method, url, **kw)
            except httpx.TransportError:
                time.sleep(2.0**attempt)
                continue
            if resp.status_code not in RETRY_STATUS:
                return resp
            wait = resp.headers.get("retry-after", "")
            time.sleep(min(float(wait) if wait.isdigit() else 2.0**attempt, MAX_PAUSE_S))
        return None


def sweep(client: Client, fields: dict[str, str], floor: float) -> tuple[list[dict], int, bool]:
    """Filings from dearest to cheapest, until the price floor. Rows, total held, finished."""
    rows: list[dict] = []
    total = 0
    order = {
        "order[0][column]": COST_COLUMN,
        "order[0][dir]": "desc",
        f"columns[{COST_COLUMN}][data]": "EstimatedCost",
        f"columns[{COST_COLUMN}][orderable]": "true",
    }
    while True:
        form = {"draw": 1, "start": len(rows), "length": PAGE, **order, **fields}
        resp = client.send("POST", SEARCH, data=form)
        if resp is None or resp.status_code != 200:
            return rows, total, False
        page = resp.json()
        total = page["recordsFiltered"]
        rows += page["data"]
        if len(page["data"]) < PAGE or page["data"][-1]["EstimatedCost"] < floor:
            return [r for r in rows if r["EstimatedCost"] >= floor], total, True


def worth_opening(row: dict) -> bool:
    if row["TypeOfWork"] not in WORK_TYPES:
        return False
    name = f"{row['ProjectName']} {row['FacilityName']}"
    return bool(LOOKS_LIKE_ONE.search(name)) or not NOT_A_DATA_CENTRE.search(name)


def fingerprint(row: dict) -> str:
    """Changes when the state updates the filing, so only then is it opened again."""
    keys = ("ProjectStatus", "EstimatedCost", "EstimatedStartDate", "EstimatedEndDate")
    return "|".join(str(row.get(k)) for k in keys)


def load_filings() -> dict | None:
    path = latest_cached_file("tdlr", "filings.json")
    return json.loads(path.read_text(encoding="utf-8")) if path else None


def fetch(*, refresh: bool = False) -> Path:
    client = Client()
    rules = robots_for(client.http, ROOT_URL)
    if rules is None or not all(rules.allows(u) for u in (SEARCH, DETAIL)):
        raise SystemExit("tdlr: robots.txt does not allow the search")
    before = {} if refresh else {f["number"]: f for f in (load_filings() or {}).get("filings", [])}
    dest = cache_dir("tdlr")

    found: dict[str, dict] = {}
    nets: list[dict] = []
    for name, fields, floor in NETS:
        rows, total, finished = sweep(client, fields, floor)
        nets.append(
            {"net": name, "search": fields, "held": total, "kept": len(rows), "finished": finished}
        )
        print(f"  {name} {fields}: {len(rows)} of {total}{'' if finished else ' (cut short)'}")
        for row in rows:
            found.setdefault(row["ProjectNumber"], {"row": row, "nets": []})["nets"].append(name)

    filings: list[dict] = []
    for number, hit in found.items():
        row = hit["row"]
        filing = {"number": number, "nets": sorted(set(hit["nets"])), "row": row}
        filings.append(filing)
        if not worth_opening(row):
            filing["outcome"] = "not_opened"
            continue
        old = before.get(number, {})
        same = old.get("file") and fingerprint(old["row"]) == fingerprint(row)
        if same and Path(old["file"]).is_file():
            filing.update(outcome="fetched", file=old["file"], fetched_at=old["fetched_at"])
            continue
        resp = client.send("GET", DETAIL + number)
        if resp is None or resp.status_code != 200:
            filing["outcome"] = "unreachable"
            continue
        path = dest / f"{number}.html"
        path.write_bytes(resp.content)
        filing.update(
            outcome="fetched",
            file=str(path),
            fetched_at=datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        )
    # A search that was cut short would make filings vanish, then look new next week.
    if not found or not all(n["finished"] for n in nets):
        raise SystemExit("tdlr: the search did not finish")
    out = dest / "filings.json"
    ledger = {
        "date": datetime.now(UTC).date().isoformat(),
        "requests": client.requests,
        "nets": nets,
        "filings": filings,
    }
    write_atomic(out, json.dumps(ledger).encode())
    opened = sum(f["outcome"] == "fetched" for f in filings)
    print(f"tdlr: {len(filings)} filings found, {opened} opened, {client.requests} requests")
    return out
