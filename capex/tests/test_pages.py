import functools

import httpx

from capex.evidence import agrees, build_evidence, grade, match_terms, passages
from capex.extract import figures, html_text, simhash, tdlr_record
from capex.fetch import pages

ROW = {
    "Name": "Vantage TX1",
    "Address": "14720 Omicron Dr, San Antonio, TX 78245",
    "Owner": "",
    "Users": "",
}


def crawl(monkeypatch, tmp_path, handler, urls, known=None):
    client = functools.partial(httpx.Client, transport=httpx.MockTransport(handler))
    monkeypatch.setattr(pages.httpx, "Client", client)
    naps = []
    monkeypatch.setattr(pages.time, "sleep", naps.append)
    rows = pages._crawl_host(urls, known or {}, tmp_path)
    return {r["url"].rsplit("/", 1)[-1]: r for r in rows}, naps


def test_robots_rules_and_crawl_delay_are_obeyed(monkeypatch, tmp_path):
    asked = []

    def handler(req):
        asked.append(req.url.path)
        if req.url.path == "/robots.txt":
            text = "User-agent: *\nCrawl-delay: 7\nDisallow: /private/"
            return httpx.Response(200, text=text)
        return httpx.Response(200, text="<p>hello</p>")

    urls = ["https://a.test/private/x", "https://a.test/open"]
    rows, naps = crawl(monkeypatch, tmp_path, handler, urls)
    assert rows["x"]["outcome"] == "robots"
    assert rows["open"]["outcome"] == "fetched"
    assert asked == ["/robots.txt", "/open"]
    assert naps == [7.0]


def test_a_host_whose_robots_file_fails_is_left_alone(monkeypatch, tmp_path):
    rows, _ = crawl(monkeypatch, tmp_path, lambda r: httpx.Response(503), ["https://a.test/p"])
    assert rows["p"]["outcome"] == "unreachable"


def test_refusals_and_challenges_are_not_read_as_content(monkeypatch, tmp_path):
    def handler(req):
        if req.url.path == "/no":
            return httpx.Response(403)
        if req.url.path == "/check":
            return httpx.Response(200, text="<title>Just a moment...</title>")
        return httpx.Response(404)

    urls = ["https://a.test/no", "https://a.test/check", "https://a.test/old"]
    rows, _ = crawl(monkeypatch, tmp_path, handler, urls)
    assert [rows[k]["outcome"] for k in ("no", "check", "old")] == ["refused", "refused", "gone"]


def test_a_second_run_asks_only_for_what_changed(monkeypatch, tmp_path):
    def handler(req):
        if req.url.path == "/robots.txt":
            return httpx.Response(404)
        if req.headers.get("if-none-match") == "v1":
            return httpx.Response(304)
        return httpx.Response(200, text="<p>x</p>", headers={"etag": "v1"})

    first, _ = crawl(monkeypatch, tmp_path, handler, ["https://a.test/p"])
    known = {"https://a.test/p": first["p"]}
    second, _ = crawl(monkeypatch, tmp_path, handler, ["https://a.test/p"], known)
    assert second["p"]["unchanged"] and second["p"]["outcome"] == "fetched"
    assert second["p"]["sha256"] == first["p"]["sha256"]


def test_figures_are_put_in_one_unit():
    text = "1.2 GW, 300-megawatt, $1.5 billion, $95 million, 242,667 sq ft"
    got = figures(text + ", 2 million square feet")
    assert got == {"mw": [300, 1200], "usd_m": [95, 1500], "sqft": [242667, 2000000]}


def test_html_text_drops_menus_and_scripts_and_finds_the_date():
    html = (
        b'<meta property="article:published_time" content="2026-02-03T10:00Z">'
        b"<nav>Menu</nav><script>var x</script><p>Body &amp; soul</p>"
    )
    parts, _, day = html_text(html)
    assert parts == ["Body & soul"]
    assert day == "2026-02-03"


def test_texas_registration_becomes_fields_without_contact_details():
    parts = ["Project Name:", "Data Center", "Project Number:", "TABS1", "Facility Name:", "TX11"]
    parts += ["Start Date:", "12/15/2023", "Estimated Cost:", "$95,823,731"]
    parts += ["Scope of Work:", "A building with 32MW capacity", "Square Footage:", "242,667 ft"]
    parts += ["Contact Name:", "A Person", "Owner Phone:", "(555) 555-0100"]
    rec = tdlr_record(parts)
    assert (rec["building"], rec["mw"], rec["usd"], rec["sqft"]) == ("TX11", 32, 95823731, 242667)
    assert rec["start"] == "2023-12-15"
    assert "Person" not in str(rec) and "555" not in str(rec)


def test_a_page_must_name_the_street_or_the_town_and_company():
    terms = match_terms(ROW)
    assert grade("Filed for 14720 Omicron Dr.", terms) == "address"
    assert grade("Vantage opens in San Antonio", terms) == "named"
    assert grade("San Antonio weather", terms) is None


def test_a_figure_far_from_the_campus_name_does_not_count():
    terms = match_terms(ROW)
    text = "San Antonio campus: 32 MW. " + "filler " * 200 + "Elsewhere, 128 MW."
    assert figures(passages(text, terms))["mw"] == [32]
    assert agrees([32.0], 33) == 32.0
    assert agrees([32.0], 128) is None


def test_agreement_stays_unreviewed_until_someone_reads_it():
    text = "Vantage in San Antonio has 32 MW. " + "word " * 100
    page = {
        "url": "u",
        "outcome": "read",
        "campuses": ["Vantage TX1"],
        "text": text,
        "figures": figures(text),
        "record": None,
    }
    site = {"id": "s", "name": "Vantage TX1", "mw_operating": 32, "mw_planned": 128}
    found = build_evidence([ROW], [page], [site])["sites"]["s"]
    assert found["agree"]["verdict"] == "unreviewed"
    review = {"s": {"verdict": "accept"}}
    found = build_evidence([ROW], [page], [site], review)["sites"]["s"]
    assert found["agree"]["verdict"] == "accept"


def test_simhash_tells_copies_from_different_pages():
    a = "the quick brown fox jumps over the lazy dog near the river bank " * 5
    assert (simhash(a) ^ simhash(a + "extra")).bit_count() <= 6
    assert (simhash(a) ^ simhash("power plants in ohio burn gas " * 10)).bit_count() > 10


def test_only_the_sec_is_sent_a_contact_address(monkeypatch, tmp_path):
    agents = {}

    def handler(req):
        agents[req.url.host] = req.headers["user-agent"]
        return httpx.Response(404)

    for url in ("https://a.test/p", "https://www.sec.gov/p"):
        crawl(monkeypatch, tmp_path, handler, [url])
    assert "@" not in agents["a.test"]
    assert "@" in agents["www.sec.gov"]
