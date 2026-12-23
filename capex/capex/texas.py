"""Clean the Texas building filings: which are data centres, which costs are typos, which campus."""

from __future__ import annotations

import re
from collections import Counter
from pathlib import Path

from capex.evidence import _norm, match_terms
from capex.extract import html_text, tdlr_record
from capex.fetch.common import latest_cached_file

# In the name or the scope of work.
SAYS_SO = re.compile(r"data\s?-?(cent(er|re)|hall)s?\b|hyperscale|critical it load|"
    r"information technology equipment|\bdata bank\b", re.I)
# Companies that build little else. A filing by one counts even when the text says nothing.
BUILDERS = re.compile(
    r"\b(vantage data|crusoe|qts|cyrusone|compass data|stream data|cipher (?:mining|compute)|"
    r"core scientific|aligned (?:data|energy)|skybox|databank|edgeconnex|digital realty|sabey|"
    r"lancium|rowan digital|terawulf|galaxy (?:helios|power|digital))",
    re.I,
)
# Mentions a data centre but is not one.
SUPPORT = re.compile(
    r"\b(parking|garage|guard|security (?:building|gate)|warehouse|office|storage|central plant|"
    r"substation|switch\s?yard|generation|power plant|visitor|cafeteria|training|"
    r"operations (?:facility|building)|operations bui)\b",
    re.I,
)
MIN_SQFT = 20_000
MIN_SQFT_PER_MW = 500  # denser than any hall built, so the megawatts are a typo
# Dollars per square foot. Data centres run from bare shells to fitted halls; past this it is a typo
# in one box or the other, or a whole campus typed into one building.
USD_PER_SQFT = (75, 6_000)


def read_filings(raw: dict) -> list[dict]:
    out = []
    for hit in raw["filings"]:
        if hit["outcome"] != "fetched":
            continue
        parts, _, _ = html_text(Path(hit["file"]).read_bytes())
        record = tdlr_record(parts)
        if record:
            out.append({**record, "nets": hit["nets"], "url": URL + record["number"]})
    return out


URL = "https://www.tdlr.texas.gov/TABS/Search/Project/"


def how_known(rec: dict) -> str | None:
    """name: says so on the front. scope: only inside the filing. owner: only by who filed it."""
    if SAYS_SO.search(f"{rec['project']} {rec['building']}"):
        return "name"
    if SAYS_SO.search(rec["scope"]):
        return "scope"
    if BUILDERS.search(rec["owner"] or ""):
        return "owner"
    return None


def cost_problem(rec: dict) -> str | None:
    if not rec["usd"] or not rec["sqft"]:
        return "no cost or floor area"
    low, high = USD_PER_SQFT
    per = rec["usd"] / rec["sqft"]
    if per > high:
        return "cost too high for the floor area"
    if per < low:
        return "cost too low for the floor area"
    return None


STAGES = {"core", "shell", "tenant", "improvement", "improvements", "fit", "out", "and"}


def _building_id(rec: dict) -> str:
    """"Building 9 Core & Shell" and "Building 9 Tenant Improvements" are both building 9."""
    words = _norm(rec["building"]).split()
    numbered = [w for w in words if re.search(r"\d", w)]
    return numbered[-1] if numbered else " ".join(w for w in words if w not in STAGES)


def is_code(building: str) -> bool:
    """"dfw20a" names one building in a town. "building 1" could be anyone's."""
    return bool(re.fullmatch(r"(?=.*\d)[a-z]{2,}[a-z0-9]{2,}", building))


def building_key(rec: dict) -> tuple[str, ...]:
    """The same building across its filings."""
    building = _building_id(rec)
    town = _norm(rec["city"])
    if is_code(building):
        return (town, building)
    return (town, building, _entity(rec["owner"] or "") or _norm(rec["project"]))


def floor_area(records: list[dict]) -> int:
    """Square feet, counting a building once however many times it was filed."""
    largest: dict[tuple, int] = {}
    for rec in records:
        key = building_key(rec)
        largest[key] = max(largest.get(key, 0), rec["sqft"])
    return sum(largest.values())


def drop_refiled(records: list[dict]) -> tuple[list[dict], int]:
    """The same town, building and cost filed again keeps only its newest filing. The owner is not
    compared, because it is often spelled another way the second time."""
    newest: dict[tuple, dict] = {}
    for rec in sorted(records, key=lambda r: (r["registered"] or "", r["number"])):
        newest[(_norm(rec["city"]), _building_id(rec), rec["usd"])] = rec
    return list(newest.values()), len(records) - len(newest)


class Campuses:
    """Which campus a filing belongs to. Town and company alone is not enough: two campuses can
    share both, so a reviewed rule comes first, then a filing the campus list cites, then the
    street address if only one campus uses it."""

    def __init__(self, epoch_rows: list[dict], ids: dict[str, str], reviewed: list[dict]) -> None:
        self.reviewed = [(re.compile(r["match"], re.I), r) for r in reviewed]
        self.cited: dict[str, str] = {}
        self.streets: dict[str, set[str]] = {}
        for row in epoch_rows:
            site = ids.get(row["Name"])
            if not site:
                continue
            for number in re.findall(r"(?:TABS|EABPRJ[AB]?)\d+", row.get("Selected Sources") or ""):
                self.cited[number] = site
            for street in match_terms(row)["street"]:
                self.streets.setdefault(street, set()).add(site)

    def find(self, rec: dict) -> str | None:
        text = " ".join([rec["project"], rec["building"], rec["owner"] or ""])
        for pattern, rule in self.reviewed:
            if pattern.search(text) and rule.get("county", rec["county"]) == rec["county"]:
                return rule["site"]
        if rec["number"] in self.cited:
            return self.cited[rec["number"]]
        where = f" {_norm(rec['address'])} "
        hits = [sites for street, sites in self.streets.items() if f" {street} " in where]
        return next(iter(hits[0])) if len(hits) == 1 and len(hits[0]) == 1 else None


LEGAL = re.compile(r"\b(llc|l l c|inc|lp|l p|ltd|corp|corporation|company|co|pbc)\b")
FILLER = re.compile(r"\b(data ?cent(?:er|re)s?|building|bldg|dc|campus|project|site|texas|tx)\b")


def _entity(name: str) -> str:
    return " ".join(LEGAL.sub(" ", _norm(name)).split())


def _code(name: str) -> str:
    """The part of a building name that identifies it, or nothing if that is too vague."""
    code = " ".join(FILLER.sub(" ", _norm(LEGAL.sub(" ", _norm(name)))).split())
    solid = re.search(r"[a-z]{2,}\s?\d", code) or len(code.split()) > 1
    return code.replace(" ", "") if solid and len(code) >= 4 else ""


# These also build offices and shops, so owning the building proves nothing.
MIXED_OWNERS = {
    "microsoft",
    "tesla",
    "linkedin",
    "google",
    "at t services",
    "samsung",
    "amazon data services",
    "space exploration technologies",
}


class Register:
    """The tax register, looked up by building name or by the company that owns the building."""

    def __init__(self, rows: list[dict]) -> None:
        self.codes: dict[str, list[dict]] = {}
        self.owners: dict[str, list[dict]] = {}
        for row in rows:
            if code := _code(row["name"]):
                self.codes.setdefault(code, []).append(row)
            for owner in row["owners"]:
                self.owners.setdefault(_entity(owner), []).append(row)

    def find(self, rec: dict) -> tuple[list[dict], str]:
        """A shared building code only counts if a company is shared too: many sites are "DFW10"."""
        text = f" {_norm(' '.join([rec['project'], rec['building'], rec['owner'] or '']))} "
        for name in (rec["building"], rec["project"]):
            rows = [
                row
                for row in self.codes.get(_code(name), [])
                if any(
                    f" {_entity(who).split(' ')[0]} " in text
                    for who in row["owners"] + row["operators"] + row["occupants"]
                    if _entity(who)
                )
            ]
            if rows:
                return rows, "name"
        owner = _entity(rec["owner"] or "")
        return ([], "") if owner in MIXED_OWNERS else (self.owners.get(owner, []), "owner")

    def occupant(self, rec: dict) -> tuple[str | None, str | None]:
        """Only when every matching registration agrees, and it is not just the owner again."""
        rows, how = self.find(rec)
        names = {_entity(o): o for row in rows for o in row["occupants"]}
        if len(names) != 1 or _entity(rec["owner"] or "") in names:
            return None, None
        return next(iter(names.values())), how


def clean(
    raw: dict,
    epoch_rows: list[dict],
    ids: dict[str, str],
    register: list[dict],
    reviewed: list[dict],
) -> dict:
    """Filings as published rows, with the count at every step."""
    read = read_filings(raw)
    outcomes = Counter(f["outcome"] for f in raw["filings"])
    dropped: Counter = Counter()
    listed = Register(register)
    kept = []
    for rec in read:
        rec["known_by"] = how_known(rec) or ("register" if listed.find(rec)[0] else None)
    # A shell may say nothing while the fit-out of the same building says what it is.
    proven = {building_key(rec) for rec in read if rec["known_by"]}
    for rec in read:
        if not rec["known_by"] and is_code(_building_id(rec)) and building_key(rec) in proven:
            rec["known_by"] = "other filing"
        if not rec["known_by"]:
            dropped["not a data centre"] += 1
        elif (rec["sqft"] or 0) < MIN_SQFT or SUPPORT.search(rec["building"]):
            dropped["small, or a support building"] += 1
        else:
            kept.append(rec)
    kept, refiled = drop_refiled(kept)
    dropped["filed again later"] = refiled
    campuses = Campuses(epoch_rows, ids, reviewed)
    for rec in kept:
        rec["cost_problem"] = cost_problem(rec)
        if rec["mw"] and rec["sqft"] / rec["mw"] < MIN_SQFT_PER_MW:
            rec["mw"] = None
        rec["usd_per_sqft"] = round(rec["usd"] / rec["sqft"]) if rec["usd"] else None
        rec["occupant"], rec["occupant_by"] = listed.occupant(rec)
        rec["site"] = campuses.find(rec)
    kept.sort(key=lambda r: (r["registered"] or "", r["number"]), reverse=True)
    page = latest_cached_file("texas_exempt", "list.html")
    return {
        "date": raw["date"],
        "nets": raw["nets"],
        "found": len(raw["filings"]),
        "opened": len(read),
        "bytes": sum(Path(f["file"]).stat().st_size for f in raw["filings"] if f.get("file")),
        "register_bytes": page.stat().st_size if page else 0,
        "outcomes": dict(outcomes),
        "dropped": dict(dropped),
        "rows": kept,
    }
