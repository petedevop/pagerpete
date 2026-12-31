"""Things that only go wrong on the second fetch."""

import csv
import json

from capex.epoch_map import epoch_to_sites
from capex.sec_load import load_sec_capex_quarters


def test_two_fetch_folders_do_not_double_the_quarters(tmp_path):
    fact = {
        "form": "10-Q",
        "start": "2026-07-01",
        "end": "2026-09-30",
        "filed": "2026-10-28",
        "val": 5_000_000_000,
    }
    tag = "PaymentsToAcquirePropertyPlantAndEquipment"
    payload = {"facts": {"us-gaap": {tag: {"units": {"USD": [fact]}}}}}
    for day in ("2026-12-19", "2026-12-31"):
        (tmp_path / day).mkdir()
        (tmp_path / day / "MSFT.json").write_text(json.dumps(payload))
    rows = load_sec_capex_quarters(tmp_path)
    assert [(r["ticker"], r["usd_bn"]) for r in rows] == [("MSFT", 5.0)]


def test_cost_and_power_come_from_the_same_day(tmp_path, monkeypatch):
    """Epoch's "current" column can already count a campus that the cutoff has not reached."""
    monkeypatch.setattr("capex.epoch_map.locate", lambda *a, **k: ("IA", 41.9, -91.7))
    main, timeline = tmp_path / "a.csv", tmp_path / "b.csv"
    cost = "Current total capital cost (2025 USD billions)"
    with main.open("w", newline="") as f:
        w = csv.DictWriter(f, ["Name", "Country", "Address", cost, "Current power (MW)"])
        w.writeheader()
        row = {"Name": "X", "Country": "United States", cost: "17", "Current power (MW)": "448"}
        w.writerow(row)
    fields = [
        "Data center",
        "Date",
        "Construction status",
        "Buildings operational",
        "IT power (MW)",
        "Total capital cost (2025 USD billions)",
    ]
    with timeline.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(fields)
        w.writerow(["X", "2026-10-01", "Roof on", "0", "0", "0"])
        w.writerow(["X", "2026-12-31", "Open", "3", "448", "16.97"])
    before = epoch_to_sites(main, timeline, run_date="2026-12-30")[0]
    after = epoch_to_sites(main, timeline, run_date="2026-12-31")[0]
    assert (before["mw_operating"], before["capex_usd_bn"]) == (None, None)
    assert (after["mw_operating"], after["capex_usd_bn"]) == (448, 16.97)
