"""Turn a raw page or PDF into text, a date and typed figures. No network here."""

from __future__ import annotations

import hashlib
import io
import logging
import re
from datetime import datetime
from html.parser import HTMLParser

SKIP_TAGS = {"script", "style", "noscript", "nav", "footer", "svg", "template"}
# Shorter than this is a page that builds itself with JavaScript, or a scan with no text layer.
MIN_TEXT = 400

NUM = r"(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)"
MW_RE = re.compile(NUM + r"\s*-?\s*(MW|megawatts?|GW|gigawatts?)(?![a-z])", re.I)
USD_UNIT = r"(trillion|billion|bn|million|mm|[BM](?![a-z]))"
USD_RE = re.compile(r"\$\s?" + NUM + r"\s*-?\s*" + USD_UNIT, re.I)
SQFT_RE = re.compile(NUM + r"\s*-?\s*(million\s+)?(?:square[\s-]f(?:ee|oo)t|sq\.?\s?ft|sf\b)", re.I)
ISO_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")


class _Text(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.skip = 0
        self.parts: list[str] = []
        self.title = ""
        self.date: str | None = None
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        if tag in SKIP_TAGS:
            self.skip += 1
        self._in_title = tag == "title"
        a = dict(attrs)
        key = a.get("property") or a.get("name") or a.get("itemprop") or ""
        if tag == "meta" and key.lower() in ("article:published_time", "datepublished", "date"):
            m = ISO_DATE.match(a.get("content") or "")
            self.date = self.date or (m and m.group(0))

    def handle_endtag(self, tag):
        if tag in SKIP_TAGS and self.skip:
            self.skip -= 1
        self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        elif not self.skip and data.strip():
            self.parts.append(data.strip())


def html_text(raw: bytes) -> tuple[list[str], str, str | None]:
    """Text nodes, title and published date."""
    head = raw[:3000].decode("ascii", "ignore")
    m = re.search(r"charset=[\"']?([\w-]+)", head, re.I)
    try:
        html = raw.decode(m.group(1) if m else "utf-8", "replace")
    except LookupError:
        html = raw.decode("utf-8", "replace")
    parser = _Text()
    parser.feed(html)
    ld = re.search(r'"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})', html)
    return parser.parts, parser.title.strip(), parser.date or (ld.group(1) if ld else None)


def pdf_text(raw: bytes) -> tuple[list[str], str, str | None]:
    from pypdf import PdfReader
    from pypdf.errors import PyPdfError

    logging.getLogger("pypdf").setLevel(logging.ERROR)
    try:
        reader = PdfReader(io.BytesIO(raw))
        parts = [page.extract_text() or "" for page in reader.pages[:150]]
        created = str((reader.metadata or {}).get("/CreationDate") or "")
    except (PyPdfError, ValueError, KeyError, TypeError, RecursionError):
        return [], "", None
    m = re.match(r"D:(\d{4})(\d{2})(\d{2})", created)
    return parts, "", "-".join(m.groups()) if m else None


def _num(text: str) -> float:
    return float(text.replace(",", ""))


def figures(text: str) -> dict[str, list[float]]:
    """Every stated power, money and floor-area figure, in one unit each."""
    mw = {_num(n) * (1000 if u[0] in "gG" else 1) for n, u in MW_RE.findall(text)}
    scale = {"t": 1e6, "b": 1e3, "m": 1.0}
    usd = {_num(n) * scale[u[0].lower()] for n, u in USD_RE.findall(text)}
    sqft = {_num(n) * (1e6 if mil else 1) for n, mil in SQFT_RE.findall(text)}
    return {
        "mw": sorted(round(v, 1) for v in mw if v >= 1),
        "usd_m": sorted(round(v, 1) for v in usd if v >= 1),
        "sqft": sorted(round(v) for v in sqft if v >= 1000),
    }


def us_date(text: str) -> str | None:
    try:
        return datetime.strptime(text.strip(), "%m/%d/%Y").date().isoformat()
    except ValueError:
        return None


COMPANY = re.compile(
    r"\b(llc|l\.l\.c|inc|lp|l\.p|llp|ltd|corp|corporation|company|co|holdings|partners|"
    r"properties|trust|group|centers?|services)\b\.?",
    re.I,
)


def _company(name: str) -> str | None:
    """A name is only kept when it is plainly a company's. Some filings name a person."""
    name = " ".join(name.split())
    name = re.split(r" c/o |(?<=inc\.) - |(?<=inc) - |(?<=llc) - ", name, flags=re.I)[0]
    return name if COMPANY.search(name) else None


def tdlr_record(parts: list[str]) -> dict | None:
    """A Texas building registration as fields. Contact names and phones are never read."""

    def after(label: str, skip: int = 1) -> str:
        i = parts.index(label) + skip if label in parts else len(parts)
        return parts[i] if i < len(parts) and not parts[i].endswith(":") else ""

    number = after("Project Number:")
    if not number:
        return None
    scope = after("Scope of Work:")
    cost = re.sub(r"[^\d]", "", after("Estimated Cost:").split(".")[0])
    area = re.sub(r"[^\d]", "", after("Square Footage:").split("ft")[0])
    return {
        "number": number,
        "project": after("Project Name:"),
        "building": after("Facility Name:") or after("Project Name:"),
        "address": after("Location Address:"),
        "city": after("Location Address:", 2).split(",")[0],
        "county": after("Location County:"),
        "work": after("Type of Work:"),
        "registered": us_date(after("Registration Date:")),
        "start": us_date(after("Start Date:")),
        "finish": us_date(after("Completion Date:")),
        "usd": int(cost) if cost else None,
        "sqft": int(area) if area else None,
        "mw": max(figures(scope)["mw"], default=None),
        "scope": scope,
        "status": after("Current Status:") or None,
        "owner": _company(after("Owner Name:")),
        "designer": _company(after("Design Firm Name:")),
    }


def simhash(text: str) -> int:
    """64-bit fingerprint: near-identical pages differ by only a few bits."""
    words = re.findall(r"[a-z0-9]+", text.lower())
    counts = [0] * 64
    for i in range(len(words) - 3):
        digest = hashlib.blake2b(" ".join(words[i : i + 4]).encode(), digest_size=8).digest()
        h = int.from_bytes(digest, "big")
        for bit in range(64):
            counts[bit] += 1 if h >> bit & 1 else -1
    return sum(1 << bit for bit in range(64) if counts[bit] > 0)
