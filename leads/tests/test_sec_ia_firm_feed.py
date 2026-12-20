from __future__ import annotations

import gzip
from pathlib import Path

from leads.schema import BuyerLead
from leads.sources import sec_ia_firm_feed as feed

FIXTURE = Path(__file__).parent / "fixtures" / "ia_firm_sample.xml"


def _gzip_fixture() -> bytes:
    return gzip.compress(FIXTURE.read_bytes())


def test_iter_advisers_filters_private_fund_rows():
    rows = list(feed.iter_advisers(_gzip_fixture()))
    crds = {r.crd for r in rows}
    assert crds == {"123456", "654321"}


def test_to_buyer_lead_maps_registered_fund_adviser():
    row = next(r for r in feed.iter_advisers(_gzip_fixture()) if r.crd == "123456")
    lead = feed.to_buyer_lead(row, feed_url="https://example.test/feed.xml.gz")
    assert lead is not None
    assert lead.company_name == "Acme Quant Advisors LLC"
    assert lead.domain == "acmequant.example"
    assert lead.buyer_kind == "private_fund_adviser"
    assert lead.state == "NY"
    assert lead.crd == "123456"
    assert lead.source_url.endswith("/123456")
    assert lead.attributes["staff"] == 12


def test_to_buyer_lead_maps_exempt_era():
    row = next(r for r in feed.iter_advisers(_gzip_fixture()) if r.crd == "654321")
    lead = feed.to_buyer_lead(row, feed_url="https://example.test/feed.xml.gz")
    assert lead is not None
    assert lead.buyer_kind == "exempt_fund_adviser"
    assert "Exempt reporting" in lead.signal


def test_wanted_enforces_aum_band_for_registered():
    row = next(r for r in feed.iter_advisers(_gzip_fixture()) if r.crd == "123456")
    assert feed.wanted(
        row,
        states=set(),
        exempt=True,
        min_aum_musd=100,
        max_aum_musd=3000,
        min_staff=3,
        max_staff=60,
        min_pooled_share=0.5,
    )
    assert not feed.wanted(
        row,
        states={"CA"},
        exempt=True,
        min_aum_musd=100,
        max_aum_musd=3000,
        min_staff=3,
        max_staff=60,
        min_pooled_share=0.5,
    )


def test_lead_id_stable():
    a = BuyerLead.new_id(source="sec_ia_firm_feed", crd="1")
    b = BuyerLead.new_id(source="sec_ia_firm_feed", crd="1")
    assert a == b