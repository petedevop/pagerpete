"""Join crawled pages to campuses: does the page name the place, and do its figures agree?"""

from __future__ import annotations

import re
from pathlib import Path

from capex.extract import MIN_TEXT, figures, html_text, pdf_text, simhash, tdlr_record

# A figure only counts if it sits this close to the campus name. A long market report quotes so
# many that one will otherwise match by luck.
NEAR_CHARS = 400
AGREE = 0.10
# Names a page uses for a company that the campus list calls something else.
ALIASES = {"openai": "open ai", "spacexai": "xai", "softbank": "sb energy"}
GENERIC = {
    "infrastructure",
    "data",
    "platform",
    "greenfield",
    "the",
    "kansas",
    "project",
    "expansion",
    "stargate",
}


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def _has(text: str, term: str) -> bool:
    return bool(term) and f" {term} " in text


def match_terms(row: dict) -> dict[str, set[str]]:
    """What to look for, from the Epoch row: street, town and the companies involved."""
    address = row.get("Address") or ""
    street = re.match(r"\s*(\d+)[\d–-]*\s+(?:[NSEW]{1,2}\.?\s+)?([A-Za-z0-9]+)", address)
    parts = [p.strip() for p in address.split(",")]
    company = {
        _norm(re.sub(r"#\w+", "", p))
        for col in ("Owner", "Users")
        for p in (row.get(col) or "").split(",")
    }
    name = _norm(row["Name"])
    company.add(name.split()[0])
    company |= {ALIASES[c] for c in company if c in ALIASES}
    town = {_norm(p) for p in parts[1:-1] if not re.search(r"\d", p)}
    for co in sorted(company, key=len, reverse=True):
        name = f" {name} ".replace(f" {co} ", " ").strip()
    words = [w for w in name.split() if not re.fullmatch(r"[a-z]{2}|\d|east|north|site", w)]
    return {
        "street": {_norm(f"{street[1]} {street[2]}")} if street else set(),
        "town": (town | {" ".join(words)} | {w for w in words if len(w) > 5} - GENERIC) - {""},
        "company": {c for c in company if len(c) > 2},
    }


def grade(text: str, terms: dict[str, set[str]]) -> str | None:
    """address: names the street. named: names the town and a company involved. Else no match."""
    padded = f" {_norm(text)} "
    if any(_has(padded, s) for s in terms["street"]):
        return "address"
    if any(_has(padded, t) for t in terms["town"]) and any(
        _has(padded, c) for c in terms["company"]
    ):
        return "named"
    return None


def passages(text: str, terms: dict[str, set[str]]) -> str:
    """Only the text near a mention of the street or town."""
    places = [t for t in terms["street"] | terms["town"] if t]
    if not places:
        return ""
    loose = "|".join(re.escape(p).replace("\\ ", r"[^a-z0-9]+") for p in places)
    hits = re.finditer(rf"\b(?:{loose})\b", text, re.I)
    return " ... ".join(text[max(0, m.start() - NEAR_CHARS) : m.end() + NEAR_CHARS] for m in hits)


def agrees(stated: list[float], ours: int | None) -> float | None:
    """The stated figure nearest ours, if it is within 10%."""
    if not ours or not stated:
        return None
    best = min(stated, key=lambda v: abs(v - ours))
    return best if abs(best - ours) <= AGREE * ours else None


def read_pages(log: list[dict]) -> list[dict]:
    """Parse every fetched file once. Adds text, date, figures and any building record."""
    pages: list[dict] = []
    seen: list[tuple[int, str]] = []
    for row in log:
        page = dict(row)
        pages.append(page)
        if row["outcome"] != "fetched":
            continue
        raw = Path(row["file"]).read_bytes()
        parts, title, day = (pdf_text if row["kind"] == "pdf" else html_text)(raw)
        text = " ".join(parts)
        record = tdlr_record(parts) if row["host"] == "www.tdlr.texas.gov" else None
        if len(text) < MIN_TEXT:
            page["outcome"] = "scan" if row["kind"] == "pdf" else "no_text"
            continue
        page["outcome"] = "read"
        print_ = simhash(text)
        twin = next((u for h, u in seen if (h ^ print_).bit_count() <= 3), None)
        if twin:
            page["same_as"] = twin
        else:
            seen.append((print_, row["url"]))
        page.update(text=text, title=title, date=day, record=record, figures=figures(text))
    return pages


def build_evidence(
    epoch_rows: list[dict], pages: list[dict], sites: list[dict], review: dict | None = None
) -> dict:
    """Per campus: pages cited, read and matched, and the stated figure nearest ours."""
    by_name = {s["name"]: s for s in sites}
    # The one campus that is published under another name.
    if "Project Jupiter" in by_name:
        by_name["OpenAI Stargate New Mexico"] = by_name["Project Jupiter"]
    out: dict[str, dict] = {}
    records: list[dict] = []
    for row in epoch_rows:
        site = by_name.get(row["Name"])
        if not site:
            continue
        terms = match_terms(row)
        cited = [p for p in pages if row["Name"] in p["campuses"]]
        found = {
            "name": site["name"],
            "cited": len(cited),
            "read": 0,
            "matched": 0,
            "best": None,
            "agree": None,
        }
        for page in cited:
            if page["outcome"] != "read":
                continue
            found["read"] += 1
            if page["record"]:
                records.append({"site": site["id"], "url": page["url"], **page["record"]})
            how = grade(page["text"], terms)
            page.setdefault("grades", {})[row["Name"]] = how
            if not how:
                continue
            found["matched"] += 1
            if how == "address" or not found["best"]:
                found["best"] = how
            stated = figures(passages(page["text"], terms))["mw"]
            if page["record"] and page["record"]["mw"]:
                stated = [page["record"]["mw"]]
            for field in ("mw_operating", "mw_planned"):
                mw = agrees(stated, site.get(field))
                if mw and not found["agree"]:
                    found["agree"] = {
                        "field": field,
                        "ours": site[field],
                        "stated": mw,
                        "url": page["url"],
                        **(review or {}).get(site["id"], {"verdict": "unreviewed"}),
                    }
        out[site["id"]] = found
    return {"sites": out, "records": records}
