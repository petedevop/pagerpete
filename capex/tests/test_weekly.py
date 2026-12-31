"""The weekly report: two saved states in, one issue out. Everything here is made up."""

import csv

import pytest

from capex import weekly
from capex.fetch import common, eia860m
from capex.resolve import troubled


def campus(id="us-tx-a", **over):
    base = {
        "id": id,
        "name": "Alpha",
        "operator": "Acme",
        "tenants": ["Acme"],
        "tickers": ["ACME"],
        "state": "TX",
        "status": "operating",
        "mw_operating": 100,
        "mw_planned": 300,
        "capex_usd_bn": 2.0,
        "first_power": "2026-01",
        "url": "https://example.com/a",
    }
    return {**base, **over}


def filing(number="TABS1", **over):
    base = {
        "number": number,
        "registered": "2026-12-28",
        "project": "Project Zed",
        "building": "Hall 1",
        "owner": "Zed LLC",
        "city": "Waco",
        "county": "McLennan",
        "usd": 200_000_000,
        "sqft": 100_000,
        "status": "Project Registered",
        "cost_problem": None,
        "url": "https://example.com/t",
    }
    return {**base, **over}


def state(id, campuses=(), texas=(), timelines=(), generators=(), **over):
    tables = {
        "campuses": list(campuses),
        "texas_filings": list(texas),
        "texas_exemptions": [],
        "company_facts": [],
        "generators": list(generators),
        "construction_spend": [{"month": "2026-10", "usd_bn": 5.0}],
    }
    base = {
        "id": id,
        "cut_at": f"{id}T00:00:00Z",
        "hashes": {"epoch": "a", "tdlr": "a"},
        "flags": {},
        "tables": tables,
        "timelines": list(timelines),
        "watch": [],
        "filings_read": [],
        "capex": [],
        "checked": {"epoch": id, "tdlr": id},
        "failed": [],
    }
    base = {**base, **over}
    base["totals"] = weekly.totals(base["tables"], base["flags"])
    return base


PREV, NOW = "2026-12-22", "2026-12-31"


def issue(prev, now, **over):
    return weekly.build_issue(prev, now, number=1, **over)


def timeline(site, date, mw):
    return {"site": site, "date": date, "it_mw": mw, "capex_usd_bn": 1.0, "buildings": 1}


def plant(**over):
    base = {
        "plant": "Gas One",
        "owner": "Utility",
        "state": "TX",
        "technology": "Gas",
        "mw": 100.0,
        "status_code": "P",
        "status": "Planned",
        "online": "2028-01",
        "nearest_site": "us-tx-a",
        "km_to_site": 10.0,
        "plant_id": 1,
        "generator_id": "A",
    }
    return {**base, **over}


def test_the_same_id_twice_gives_the_same_issue(tmp_path):
    data = tmp_path / "site-data"
    (data / "tables").mkdir(parents=True)
    content = tmp_path / "weekly"
    weekly.save_state(content, state(PREV, [campus()]))
    now = state(NOW, [campus(mw_operating=200)])
    first = weekly.cut(content, now)
    again = weekly.cut(content, now)
    assert first == again
    assert first["previous"] == PREV and first["number"] == 1
    assert first["totals"]["mw_operating"] == {"now": 200, "prev": 100}


def test_an_old_issue_cannot_be_rewritten(tmp_path):
    weekly.save_state(tmp_path, state(PREV, [campus()]))
    weekly.cut(tmp_path, state("2026-12-31", [campus()]))
    weekly.cut(tmp_path, state("2027-01-07", [campus()]))
    with pytest.raises(SystemExit, match="newer"):
        weekly.cut(tmp_path, state("2026-12-31", [campus()]))
    assert sorted(p.name for p in (tmp_path / "state").iterdir()) == ["2026-12-31", "2027-01-07"]


def test_a_saved_state_reads_back_with_its_types(tmp_path):
    weekly.save_state(tmp_path, state(PREV, [campus()], [filing()], flags={"us-tx-a": ["delay"]}))
    back = weekly.load_saved(tmp_path, PREV)
    assert back["tables"]["campuses"][0]["mw_operating"] == 100
    assert back["tables"]["campuses"][0]["tickers"] == ["ACME"]
    assert back["tables"]["texas_filings"][0]["usd"] == 200_000_000
    assert back["flags"] == {"us-tx-a": ["delay"]}


@pytest.mark.parametrize(
    ("date", "basis"),
    [
        ("2026-12-25", "estimate_reached"),
        ("2026-12-31", "estimate_reached"),
        ("2026-12-22", "new_information"),
        ("2027-02-01", "new_information"),
    ],
)
def test_an_estimate_reached_is_not_news(date, basis):
    old = state(PREV, [campus()], timelines=[timeline("us-tx-a", date, 200)])
    out = issue(old, state(NOW, [campus(mw_operating=200)]))
    assert [c["basis"] for c in out["campuses"]["changed"]] == [basis]


def test_renames_are_not_changes():
    old = state(PREV, [campus()])
    new = state(NOW, [campus(operator="Other", tenants=["B"], name="Alpha 2")])
    assert issue(old, new)["campuses"] == {"added": [], "removed": [], "changed": []}


def test_a_stale_source_says_it_did_not_change():
    old = state(PREV)
    new = state(NOW, hashes={"epoch": "a", "tdlr": "b"}, failed=["epoch"])
    by_id = {s["id"]: s for s in issue(old, new)["sources"]}
    assert (by_id["epoch"]["changed"], by_id["epoch"]["failed"]) == (False, True)
    assert by_id["tdlr"]["changed"] is True


def test_the_watch_list_never_touches_a_total():
    read = [
        filing("TABS2", work="New Construction", scope="s"),
        filing("TABS3", work="Renovation/Alteration", scope="s"),
        filing("TABS4", work="New Construction", usd=99_000_000, scope="s"),
        filing("TABS5", work="New Construction", project="Plain", building="DFW20", scope="s"),
        filing("TABS6", work="New Construction", registered="2026-12-21", scope="s"),
        filing("TABS1", work="New Construction", scope="s"),
    ]
    out = issue(state(PREV), state(NOW, texas=[filing()], filings_read=read))
    assert sorted(w["number"] for w in out["texas"]["watch"]) == ["TABS2", "TABS5"]
    assert out["totals"]["texas_filings"] == {"now": 1, "prev": 0}
    assert out["totals"]["texas_usd_bn"] == {"now": 0.2, "prev": 0.0}


def test_a_filing_made_later_on_the_day_of_the_last_issue_is_watched_once():
    same_day = [
        filing("TABS7", work="New Construction", registered=PREV, scope="s"),
        filing("TABS8", work="New Construction", registered=PREV, scope="s"),
    ]
    old = state(PREV, watch=[same_day[0]])
    out = issue(old, state(NOW, filings_read=same_day))
    assert [w["number"] for w in out["texas"]["watch"]] == ["TABS8"]


def test_new_and_revised_texas_filings():
    old = state(PREV, texas=[filing()])
    new = state(NOW, texas=[filing(usd=300_000_000), filing("TABS9", registered="2026-12-20")])
    out = issue(old, new)["texas"]
    assert [(f["number"], f["late"]) for f in out["new"]] == [("TABS9", True)]
    assert [(r["field"], r["prev"], r["next"]) for r in out["revised"]] == [
        ("usd", 200_000_000, 300_000_000)
    ]


def test_a_new_campus_does_not_create_power_changes():
    old = state(PREV, [campus()], generators=[plant(km_to_site=400.0)])
    moved = plant(nearest_site="us-tx-b", km_to_site=5.0)
    new = state(NOW, [campus(), campus("us-tx-b")], generators=[moved])
    out = issue(old, new)
    assert out["power"] == {"changed": [], "added": [], "removed": []}
    assert [c["id"] for c in out["campuses"]["added"]] == ["us-tx-b"]


def test_a_plant_that_moves_its_date_near_a_campus_is_power_news():
    old = state(PREV, [campus()], generators=[plant()])
    new = state(NOW, [campus()], generators=[plant(online="2029-01")])
    assert issue(old, new)["power"]["changed"][0]["online"] == {"now": "2029-01", "prev": "2028-01"}


def test_weeks_cross_the_year_boundary():
    rows = [
        filing("A", registered="2025-12-31", usd=10),
        filing("B", registered="2027-01-01", usd=20),
        filing("C", registered="2027-01-02", usd=30, cost_problem="typo"),
    ]
    weeks = weekly.weeks(rows, "2027-01-04")
    assert len(weeks) == 52
    assert weeks[-1] == {"start": "2027-01-04", "count": 0, "usd": 0}
    assert weeks[-2] == {"start": "2026-12-28", "count": 2, "usd": 20}
    assert weeks[0]["start"] == "2026-01-12"


def test_the_calendar_keeps_the_next_45_days_and_labels_guesses():
    capex = [
        {"ticker": "META", "period_end": "2025-12-31", "filed": "2026-01-29", "usd_bn": 1.0},
        {"ticker": "META", "period_end": "2026-09-30", "filed": "2026-10-28", "usd_bn": 2.0},
    ]
    official = [
        {"date": "2027-01-25", "what": "Census", "url": "u"},
        {"date": "2027-03-25", "what": "Too far", "url": "u"},
    ]
    out = weekly.calendar(official, capex, NOW)
    assert [(c["date"], c["kind"]) for c in out] == [
        ("2027-01-25", "official"),
        ("2027-01-28", "expected"),
    ]


def test_company_capex_matches_quarters_by_date():
    capex = [
        {"ticker": "ACME", "period_end": e, "filed": e, "usd_bn": v}
        for e, v in (("2026-09-30", 3.0), ("2026-06-30", 2.0), ("2025-09-30", 1.0))
    ]
    rows = issue(state(PREV, [campus()]), state(NOW, [campus()], capex=capex))["companies"]
    assert rows[0]["capex"] == {
        "period_end": "2026-09-30",
        "usd_bn": 3.0,
        "prev_quarter_bn": 2.0,
        "year_ago_bn": 1.0,
        "known_on": "2026-09-30",
    }


def test_flagged_means_the_same_kinds_as_the_map():
    assert troubled({"flags": [{"kind": "delay"}]})
    assert not troubled({"flags": [{"kind": "lawsuit"}]})


def test_the_timeline_follows_a_campus_that_curation_renames(tmp_path, monkeypatch):
    monkeypatch.setattr("capex.epoch_map.locate", lambda *a, **k: ("TX", 32.0, -99.0))
    monkeypatch.setattr(
        "capex.weekly.load_sites", lambda: [{"id": "us-tx-kept", "name": "New", "match": "Old"}]
    )
    with (tmp_path / "data_centers.csv").open("w", newline="") as f:
        csv.writer(f).writerows([["Name", "Country", "Address"], ["Old", "United States", ""]])
    with (tmp_path / "data_center_timelines.csv").open("w", newline="") as f:
        head = ["Data center", "Date", "Buildings operational", "IT power (MW)"]
        csv.writer(f).writerows([head, ["Old", "2027-01-01", "1", "50"]])
    assert [r["site"] for r in weekly.read_timelines(tmp_path, NOW)] == ["us-tx-kept"]


def test_a_failed_eia_fetch_keeps_last_months_file(tmp_path, monkeypatch):
    monkeypatch.setattr(common, "RAW", tmp_path)
    old = tmp_path / "eia860m" / "2020-01-01"
    old.mkdir(parents=True)
    (old / "eia860m.xlsx").write_bytes(b"PK old")

    class Down:
        def __init__(self, *a, **k): ...
        def __enter__(self):
            return self

        def __exit__(self, *a): ...
        def get(self, url):
            raise eia860m.httpx.ConnectError("down")

    monkeypatch.setattr(eia860m.httpx, "Client", Down)
    with pytest.raises(eia860m.httpx.HTTPError):
        eia860m.fetch()
    assert [p.name for p in (tmp_path / "eia860m").iterdir()] == ["2020-01-01"]
    assert common.latest_cached_file("eia860m", "*.xlsx") == old / "eia860m.xlsx"


def test_one_failed_source_does_not_stop_the_rest(tmp_path, monkeypatch):
    from capex import fetch

    ran = []

    def bad(**k):
        raise ValueError("boom")

    monkeypatch.setattr(fetch, "RAW", tmp_path)
    monkeypatch.setattr(fetch, "FETCHERS", {"eia860m": bad, "tdlr": lambda **k: ran.append(1)})
    fetch.run_fetch()
    assert ran == [1]
    assert weekly.failed_sources(tmp_path) == ["eia860m"]
    monkeypatch.setattr(fetch, "FETCHERS", {"epoch": bad})
    with pytest.raises(SystemExit):
        fetch.run_fetch()
    assert weekly.failed_sources(tmp_path) == ["eia860m", "epoch"]
