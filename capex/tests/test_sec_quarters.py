from capex.fetch.sec_xbrl import quarters_from_companyfacts

PPE = "PaymentsToAcquirePropertyPlantAndEquipment"
PRODUCTIVE = "PaymentsToAcquireProductiveAssets"


def fact(start: str, end: str, bn: float, filed: str, form: str = "10-Q") -> dict:
    return {"start": start, "end": end, "val": bn * 1e9, "filed": filed, "form": form}


def payload(**concepts: list[dict]) -> dict:
    return {"facts": {"us-gaap": {c: {"units": {"USD": f}} for c, f in concepts.items()}}}


def by_end(p: dict) -> dict[str, dict]:
    return {r["period_end"]: r for r in quarters_from_companyfacts(p, "MSFT")}


def test_ytd_to_quarter_diff():
    q = by_end(
        payload(
            **{
                PPE: [
                    fact("2026-07-01", "2026-09-30", 5, "2026-10-29"),
                    fact("2026-07-01", "2026-12-31", 11, "2027-01-28"),
                ]
            }
        )
    )
    assert q["2026-09-30"]["usd_bn"] == 5.0
    assert q["2026-12-31"]["usd_bn"] == 6.0
    assert q["2026-12-31"]["known_at"] == "2027-01-28T00:00:00Z"


def test_prior_year_comparative_does_not_move_known_at():
    q = by_end(
        payload(
            **{
                PPE: [
                    fact("2025-07-01", "2025-09-30", 19.4, "2025-10-29"),
                    fact("2025-07-01", "2025-09-30", 19.4, "2026-10-28"),
                    fact("2026-07-01", "2026-09-30", 39.4, "2026-10-28"),
                ]
            }
        )
    )
    assert q["2025-09-30"]["filed"] == "2025-10-29"
    assert q["2026-09-30"]["usd_bn"] == 39.4


def test_uses_the_tag_the_newest_filing_uses():
    q = by_end(
        payload(
            **{
                PPE: [fact("2016-01-01", "2016-03-31", 4.9, "2016-04-29")],
                PRODUCTIVE: [fact("2026-07-01", "2026-09-30", 60, "2026-10-30")],
            }
        )
    )
    assert list(q) == ["2026-09-30"]
