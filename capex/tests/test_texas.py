import pytest

from capex import extract, texas
from capex.fetch import tdlr, texas_exempt


def rec(**over):
    base = {
        "number": "TABS1",
        "project": "Apex HB3",
        "building": "Apex HB3",
        "owner": "Nexus Data Centers Hubbard, LLC",
        "scope": "Single storey data center",
        "address": "1 Main St",
        "city": "Hubbard",
        "county": "Hill",
        "registered": "2026-01-01",
        "usd": 400_000_000,
        "sqft": 400_000,
    }
    return {**base, **over}


REGISTER = [
    {
        "name": "Hubbard",
        "owners": ["Nexus Data Centers Hubbard LLC"],
        "occupants": ["Anthropic, PBC"],
        "operators": [],
    },
    {"name": "DFW10", "owners": ["DB Red Oak LLC"], "occupants": ["Oracle"], "operators": []},
]


def test_a_codename_is_caught_by_what_the_filing_says_inside():
    assert texas.how_known(rec()) == "scope"
    assert texas.how_known(rec(building="Data Hall 2")) == "name"
    assert texas.how_known(rec(scope="Shell", owner="CyrusOne LP")) == "owner"
    assert texas.how_known(rec(scope="A new primary school", owner="Conroe ISD")) is None


@pytest.mark.parametrize(
    ("usd", "sqft", "problem"),
    [
        (400_000_000, 400_000, None),
        (8_000_000_000, 288_355, "cost too high for the floor area"),
        (10_000_000, 400_000, "cost too low for the floor area"),
        (None, 400_000, "no cost or floor area"),
    ],
)
def test_a_cost_must_suit_the_floor_area(usd, sqft, problem):
    assert texas.cost_problem(rec(usd=usd, sqft=sqft)) == problem


def test_shell_and_fit_out_filed_at_the_same_cost_count_once():
    shell = rec(number="A", building="Building 9 Core & Shell")
    fit_out = rec(number="B", building="Building 9 Tenant Improvements", registered="2026-02-01")
    other = rec(number="C", building="Building 10 Core & Shell")
    core = rec(number="D", building="Campus Core Core & Shell")
    core_fit_out = rec(number="E", building="Campus Core Tenant Improvement", owner="Other LLC")
    kept, dropped = texas.drop_refiled([shell, fit_out, other, core, core_fit_out])
    assert ({r["number"] for r in kept}, dropped) == ({"B", "C", "E"}, 2)


def test_an_owner_is_a_company_and_never_the_person_beside_it():
    assert extract._company("Apple, Inc. - Ms. A Person") == "Apple, Inc."
    assert extract._company("Sharka LLC c/o Agent Co.") == "Sharka LLC"
    assert extract._company("A Person") is None


def test_occupant_needs_the_same_owner_or_a_shared_name_and_company():
    register = texas.Register(REGISTER)
    assert register.occupant(rec()) == ("Anthropic, PBC", "owner")
    # Two firms both call a building DFW10. The code alone proves nothing.
    assert register.occupant(rec(building="DFW10", owner="CyrusOne LP")) == (None, None)


def test_occupant_is_left_blank_when_registrations_disagree():
    more = [{**REGISTER[0], "name": "Hubbard 2", "occupants": ["Google LLC"]}]
    assert texas.Register(REGISTER + more).occupant(rec()) == (None, None)


def test_campus_comes_from_a_reviewed_rule_a_citation_or_a_street_only_one_campus_uses():
    epoch = [
        {"Name": "One", "Address": "5502 Spinks Rd, Abilene, TX 79601", "Selected Sources": ""},
        {"Name": "Two", "Address": "5502 Spinks Rd, Abilene, TX 79601", "Selected Sources": ""},
        {"Name": "Three", "Address": "", "Selected Sources": "see TABS2026017746"},
    ]
    for row in epoch:
        row |= {"Owner": "", "Users": ""}
    ids = {"One": "one", "Two": "two", "Three": "three"}
    rules = [{"match": "project plaid", "county": "Taylor", "site": "one"}]
    campuses = texas.Campuses(epoch, ids, rules)
    assert campuses.find(rec(project="Project Plaid", county="Taylor")) == "one"
    assert campuses.find(rec(project="Project Plaid", county="Hill")) is None
    assert campuses.find(rec(number="TABS2026017746")) == "three"
    assert campuses.find(rec(address="5502 Spinks Rd")) is None


def test_search_opens_buildings_and_skips_what_the_name_rules_out():
    row = {"TypeOfWork": 9001, "ProjectName": "Project Falcon", "FacilityName": "Building 1"}
    assert tdlr.worth_opening(row)
    assert not tdlr.worth_opening({**row, "ProjectName": "Fate High School"})
    assert tdlr.worth_opening({**row, "ProjectName": "School Street Data Center"})
    assert not tdlr.worth_opening({**row, "TypeOfWork": 1})


def test_tax_register_keeps_every_occupant():
    cells = ["Site A", "1/2/2025", "Owner LLC", "123-1", "Oracle<br>OpenAI", "123-2", "", "", ""]
    table = "<table><tr><th>x</th></tr><tr>" + "".join(f"<td>{c}</td>" for c in cells)
    (row,) = texas_exempt.parse(table + "</tr></table>")
    assert row["occupants"] == ["Oracle", "OpenAI"]
    assert (row["registration"], row["effective"], row["ends"]) == ("123", "2025-01-02", None)


def test_a_building_is_counted_once_and_a_silent_shell_is_known_by_its_fit_out():
    shell = rec(building="DFW20A", project="DFW20A", owner="CL Freestone 1 LLC", sqft=300_000)
    fit_out = {**shell, "owner": "C1 Freestone 1, LLC", "project": "DFW20A FIT-OUT"}
    assert texas.building_key(shell) == texas.building_key(fit_out)
    assert texas.floor_area([shell, fit_out]) == 300_000
    # "Building 1" is only the same building when the owner matches.
    one, other = rec(building="Building 1"), rec(building="Building 1", owner="Other LLC")
    assert texas.floor_area([one, other]) == 800_000
