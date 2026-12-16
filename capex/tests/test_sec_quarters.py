from capex.fetch.sec_xbrl import quarters_from_companyfacts


def test_ytd_to_quarter_diff():
    payload = {
        "facts": {
            "us-gaap": {
                "PaymentsToAcquirePropertyPlantAndEquipment": {
                    "units": {
                        "USD": [
                            {
                                "fy": 2026,
                                "fp": "Q1",
                                "form": "10-Q",
                                "filed": "2026-10-29",
                                "end": "2026-09-30",
                                "val": 5_000_000_000,
                            },
                            {
                                "fy": 2026,
                                "fp": "Q2",
                                "form": "10-Q",
                                "filed": "2027-01-28",
                                "end": "2026-12-31",
                                "val": 11_000_000_000,
                            },
                        ]
                    }
                }
            }
        }
    }
    q = quarters_from_companyfacts(payload, "MSFT")
    assert len(q) == 2
    by_end = {r["period_end"]: r["usd_bn"] for r in q}
    assert by_end["2026-09-30"] == 5.0
    assert by_end["2026-12-31"] == 6.0