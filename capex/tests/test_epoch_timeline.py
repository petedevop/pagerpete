from capex.epoch_map import _timeline_planned_metrics


def test_timeline_backfill_respects_cutoff():
    rows = [
        {"Date": "2026-01-01", "IT power (MW)": "0", "Total capital cost (2025 USD billions)": "0"},
        {
            "Date": "2026-12-31",
            "IT power (MW)": "145",
            "Total capital cost (2025 USD billions)": "5.49",
            "Buildings operational": "1",
        },
        {
            "Date": "2027-08-28",
            "IT power (MW)": "291",
            "Total capital cost (2025 USD billions)": "11.02",
            "Buildings operational": "2",
        },
    ]
    mw, cap, op = _timeline_planned_metrics(rows, cutoff="2026-12-16")
    assert mw == 145
    assert cap == 5.49
    assert op == 145