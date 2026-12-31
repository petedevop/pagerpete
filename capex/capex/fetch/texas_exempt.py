"""Data centres registered for the Texas sales tax exemption, with who owns and who occupies each.

The names here are the operators' own building codes, which the construction filings also use.
"""

from __future__ import annotations

import re
from datetime import date
from html.parser import HTMLParser
from pathlib import Path

import httpx

from capex.extract import us_date
from capex.fetch.common import cache_dir, latest_cached_file, write_atomic
from capex.fetch.pages import USER_AGENT, robots_for

ROOT_URL = "https://comptroller.texas.gov"
URL = f"{ROOT_URL}/taxes/data-centers/data-center-lists.php"
FIELDS = (
    "name",
    "effective",
    "owner",
    "owner_ref",
    "occupant",
    "occupant_ref",
    "operator",
    "operator_ref",
    "ends",
)


def fetch(*, refresh: bool = False) -> Path:
    with httpx.Client(
        timeout=60.0, follow_redirects=True, headers={"User-Agent": USER_AGENT}
    ) as client:
        rules = robots_for(client, ROOT_URL)
        if rules is None or not rules.allows(URL):
            raise SystemExit("texas_exempt: robots.txt does not allow the list")
        resp = client.get(URL)
        resp.raise_for_status()
    rows = parse(resp.text)
    if not rows:
        raise SystemExit("texas_exempt: no data centres on the page")
    out = cache_dir("texas_exempt") / "list.html"
    write_atomic(out, resp.content)
    print(f"texas_exempt: {len(rows)} registered data centres")
    return out


class _Tables(HTMLParser):
    """Cells as lists, because one data centre can have several occupants."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.tables: list[list[list[list[str]]]] = []
        self.cell: list[str] | None = None

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.tables.append([])
        elif tag == "tr" and self.tables:
            self.tables[-1].append([])
        elif tag in ("td", "th") and self.tables and self.tables[-1]:
            self.cell = []
            self.tables[-1][-1].append(self.cell)

    def handle_endtag(self, tag):
        if tag in ("td", "th", "table"):
            self.cell = None

    def handle_data(self, data):
        text = re.sub(r"\s+", " ", data).strip()
        if self.cell is not None and text:
            self.cell.append(text)


def parse(html: str) -> list[dict]:
    parser = _Tables()
    parser.feed(html)
    rows: list[dict] = []
    for i, table in enumerate(parser.tables):
        for cells in table[1:]:
            if len(cells) != len(FIELDS) or not cells[0]:
                continue
            row = dict(zip(FIELDS, cells, strict=True))
            refs = row["owner_ref"] + row["occupant_ref"] + row["operator_ref"]
            rows.append(
                {
                    "registration": refs[0].split("-")[0] if refs else None,
                    "name": " ".join(row["name"]),
                    "large_project": i == 1,
                    "effective": us_date(" ".join(row["effective"])),
                    "ends": us_date(" ".join(row["ends"])),
                    "owners": list(dict.fromkeys(row["owner"])),
                    "occupants": list(dict.fromkeys(row["occupant"])),
                    "operators": list(dict.fromkeys(row["operator"])),
                }
            )
    return rows


def load() -> tuple[list[dict], str | None]:
    path = latest_cached_file("texas_exempt", "list.html")
    if not path:
        return [], None
    return parse(path.read_text(encoding="utf-8")), date.fromisoformat(path.parent.name).isoformat()
