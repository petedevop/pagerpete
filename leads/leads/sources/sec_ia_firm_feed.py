"""SEC daily Investment Adviser compilation feed (IA_FIRM_SEC_Feed).

The SEC publishes a gzipped XML compilation each business day at
``reports.adviserinfo.sec.gov``. It is the machine-readable sibling of IAPD search:
every registered and exempt reporting adviser with Item 5 assets, staff, client mix,
and private-fund indicators. That makes it a high-signal source for hedge, credit and
quant desks that buy alternative data pipelines — without scraping the HTML site.

Free and public; SEC fair-access requires a descriptive User-Agent (see ``leads.http``).
"""

from __future__ import annotations

import gzip
import html
import re
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from leads.domain import company_domain
from leads.http import PoliteClient
from leads.schema import BuyerLead

SOURCE_ID = "sec_ia_firm_feed"
FEED_URL = (
    "https://reports.adviserinfo.sec.gov/reports/CompilationReports/IA_FIRM_SEC_Feed_{day}.xml.gz"
)
PROFILE_URL = "https://adviserinfo.sec.gov/firm/summary/{crd}"

_FIRM = re.compile(r"<Firm>(.*?)</Firm>", re.S)
_TAG = re.compile(r"<(\w+)\b([^>]*?)/?>")
_ATTR = re.compile(r'(\w+)="([^"]*)"')
_WEB = re.compile(r"<WebAddr>([^<]+)</WebAddr>")
_UPPER = frozenset({"LLC", "LP", "L.P.", "LLP", "AI", "II", "III"})


@dataclass(frozen=True)
class AdviserRow:
    crd: str
    name: str
    city: str
    state: str
    website: str
    aum_musd: float
    pooled_musd: float
    staff: int
    exempt: bool


def _tags(block: str) -> dict[str, dict[str, str]]:
    out: dict[str, dict[str, str]] = {}
    for tag, attrs in _TAG.findall(block):
        out.setdefault(tag, {k: html.unescape(v) for k, v in _ATTR.findall(attrs)})
    return out


def _num(attrs: dict[str, str], key: str) -> float:
    try:
        return float(attrs.get(key) or 0)
    except ValueError:
        return 0.0


def parse_adviser_block(block: str) -> AdviserRow | None:
    tags = _tags(block)
    info, addr = tags.get("Info", {}), tags.get("MainAddr", {})
    firm_type, item2b = tags.get("Rgstn", {}).get("FirmType"), tags.get("Item2B", {})
    exempt = firm_type == "ERA" and item2b.get("Q2B2") == "Y" and item2b.get("Q2B1") != "Y"
    if not exempt and (firm_type != "Registered" or tags.get("Item7B", {}).get("Q7B") != "Y"):
        return None
    sites = [w.strip() for w in _WEB.findall(block) if company_domain(html.unescape(w.strip()))]
    crd = info.get("FirmCrdNb", "")
    name = (info.get("BusNm") or info.get("LegalNm") or "").strip()
    if not crd or not name:
        return None
    return AdviserRow(
        crd=crd,
        name=name,
        city=addr.get("City", "").title(),
        state=addr.get("State", ""),
        website=html.unescape(sites[0]) if sites else "",
        aum_musd=_num(tags.get("Item5F", {}), "Q5F2C") / 1e6,
        pooled_musd=_num(tags.get("Item5D", {}), "Q5DF3") / 1e6,
        staff=int(_num(tags.get("Item5A", {}), "TtlEmp")),
        exempt=exempt,
    )


def iter_advisers(feed_bytes: bytes) -> Iterator[AdviserRow]:
    text = gzip.decompress(feed_bytes).decode("iso-8859-1")
    for match in _FIRM.finditer(text):
        row = parse_adviser_block(match.group(1))
        if row:
            yield row


def _title(name: str) -> str:
    return " ".join(w if w.rstrip(",") in _UPPER else w.title() for w in name.split())


def wanted(
    row: AdviserRow,
    *,
    states: set[str],
    exempt: bool,
    min_aum_musd: float,
    max_aum_musd: float,
    min_staff: int,
    max_staff: int,
    min_pooled_share: float,
) -> bool:
    if not (row.state and row.website):
        return False
    if states and row.state.upper() not in states:
        return False
    if row.exempt:
        return exempt
    if row.aum_musd < min_aum_musd or row.aum_musd > max_aum_musd:
        return False
    if row.staff < min_staff or row.staff > max_staff:
        return False
    if row.aum_musd > 0 and row.pooled_musd < min_pooled_share * row.aum_musd:
        return False
    return True


def feed_url_for_day(day: datetime) -> str:
    return FEED_URL.format(day=day.strftime("%m_%d_%Y"))


def latest_feed_bytes(
    client: PoliteClient,
    *,
    lookback_days: int = 10,
    cache_path: Path | None = None,
) -> tuple[str, bytes]:
    if cache_path and cache_path.is_file():
        return str(cache_path), cache_path.read_bytes()
    today = datetime.now(UTC).date()
    last_err: str | None = None
    for back in range(lookback_days + 1):
        day = today - timedelta(days=back)
        url = feed_url_for_day(datetime.combine(day, datetime.min.time(), tzinfo=UTC))
        resp = client.get(url)
        if resp.status_code == 200 and resp.content[:2] == b"\x1f\x8b":
            if cache_path:
                cache_path.parent.mkdir(parents=True, exist_ok=True)
                cache_path.write_bytes(resp.content)
            return url, resp.content
        last_err = f"HTTP {resp.status_code}"
    raise RuntimeError(f"no SEC IA_FIRM_SEC_Feed in last {lookback_days} days ({last_err})")


def to_buyer_lead(row: AdviserRow, *, feed_url: str) -> BuyerLead | None:
    domain = company_domain(row.website)
    if not domain:
        return None
    name = _title(row.name)
    kind = "exempt_fund_adviser" if row.exempt else "private_fund_adviser"
    if row.exempt:
        signal = "Exempt reporting adviser (private-fund exemption; under USD 150M in the US)"
    else:
        signal = (
            f"SEC-registered private fund adviser; USD {row.aum_musd:,.0f}M AUM, "
            f"{row.staff} staff, pooled funds USD {row.pooled_musd:,.0f}M"
        )
    return BuyerLead(
        lead_id=BuyerLead.new_id(source=SOURCE_ID, crd=row.crd),
        source=SOURCE_ID,
        company_name=name,
        domain=domain,
        buyer_kind=kind,
        city=row.city or None,
        state=row.state or None,
        country="US",
        signal=signal,
        source_url=PROFILE_URL.format(crd=row.crd),
        crd=row.crd,
        attributes={
            "website": row.website,
            "feed_url": feed_url,
            "aum_musd": round(row.aum_musd, 2),
            "pooled_musd": round(row.pooled_musd, 2),
            "staff": row.staff,
            "exempt": row.exempt,
        },
        fetched_at=BuyerLead.now_iso(),
    )


def fetch_leads(
    *,
    client: PoliteClient | None = None,
    cache_path: Path | None = None,
    limit: int = 0,
    states: str = "",
    include_exempt: bool = True,
    min_aum_musd: float = 100.0,
    max_aum_musd: float = 3000.0,
    min_staff: int = 3,
    max_staff: int = 60,
    min_pooled_share: float = 0.5,
    lookback_days: int = 10,
) -> list[BuyerLead]:
    client = client or PoliteClient()
    state_set = {s.strip().upper() for s in states.split(",") if s.strip()}
    feed_url, body = latest_feed_bytes(client, lookback_days=lookback_days, cache_path=cache_path)
    out: list[BuyerLead] = []
    for row in iter_advisers(body):
        if not wanted(
            row,
            states=state_set,
            exempt=include_exempt,
            min_aum_musd=min_aum_musd,
            max_aum_musd=max_aum_musd,
            min_staff=min_staff,
            max_staff=max_staff,
            min_pooled_share=min_pooled_share,
        ):
            continue
        lead = to_buyer_lead(row, feed_url=feed_url)
        if lead:
            out.append(lead)
        if limit and len(out) >= limit:
            break
    return out


def source_meta() -> dict[str, Any]:
    return {
        "id": SOURCE_ID,
        "title": "SEC IA Firm SEC Feed (daily compilation)",
        "docs": "https://www.sec.gov/about/researchers/ia-firm-feed",
        "endpoint": FEED_URL,
    }