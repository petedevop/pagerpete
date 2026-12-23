import pytest

from capex import epoch_map
from capex.epoch_map import (
    _map_status,
    _row_mw,
    full_build_mw,
    latest_row,
    locate,
    state_from_address,
)

ROWS = [
    {"Date": "2026-06-30", "IT power (MW)": "237", "Buildings operational": "3"},
    {"Date": "2028-01-23", "IT power (MW)": "316", "Buildings operational": "4"},
]


def test_operating_mw_ignores_forecast_rows():
    assert _row_mw(latest_row(ROWS, cutoff="2026-12-16")) == 237
    assert latest_row(ROWS, cutoff="2026-01-01") is None


def test_full_build_counts_forecast_rows():
    assert full_build_mw(ROWS, 237.0) == 316
    assert full_build_mw([], 50.0) == 50
    assert full_build_mw([], None) is None


def test_delay_in_a_forecast_note_is_not_a_paused_campus():
    note = "We assume a roughly 6-month delay after Building 4."
    assert _map_status(237, note) == "operating"
    assert _map_status(None, note) == "construction"
    assert _map_status(None, "Construction paused since March.") == "paused"
    assert _map_status(None, None) == "announced"


@pytest.mark.parametrize(
    ("address", "state"),
    [
        ("4581 Webb St, Pryor, OK 74361", "OK"),
        ("1772-2396 145th St, Rosemount, MN 55068, USA", "MN"),
        ("601 Kuna Mora Rd,  Kuna ID 83634", "ID"),
        ("2205 Industrial South Rd, Dalton, GA, 30721", "GA"),
        ("5400 Prosperity Dr NW, Toney, AL", "AL"),
        ("14651-15249 Gold Coast Rd 68138 Papillion Nebraska, USA", "NE"),
        ("2950 S. Litchfield Road", None),
    ],
)
def test_state_from_messy_addresses(address, state):
    assert state_from_address(address) == state


def test_a_campus_that_cannot_be_placed_stops_the_build(monkeypatch):
    monkeypatch.setattr(epoch_map, "geocode_address", lambda *a, **k: None)
    with pytest.raises(SystemExit, match="cannot place 'Nowhere'"):
        locate("Nowhere", "1 Main St, Nowhere, TX 79999")


def test_state_and_postcode_alone_are_not_looked_up(monkeypatch):
    asked = []
    monkeypatch.setattr(epoch_map, "geocode_address", lambda a, **k: asked.append(a))
    with pytest.raises(SystemExit):
        locate("Nowhere", "Cheyenne, WY 82007, USA")
    assert asked == ["Cheyenne, WY 82007, USA, USA"]
