import csv
import json

import duckdb

from capex.curated_load import load_source_register
from capex.filings_pit import _revisions
from capex.tables import TABLES, write_tables


def fact(filed, val, end="2024-12-31"):
    return {
        "start": "2024-01-01",
        "end": end,
        "val": val,
        "accn": f"0-{filed}",
        "filed": filed,
        "form": "10-K",
    }


def test_a_restated_figure_is_a_new_revision_and_a_repeat_is_not():
    facts = [fact("2025-02-01", 10), fact("2025-05-01", 10), fact("2026-02-01", 12)]
    rows = _revisions("MSFT", "capex_paid", "Tag", facts)
    assert [(r["revision"], r["usd"], r["known_on"]) for r in rows] == [
        (0, 10, "2025-02-01"),
        (1, 12, "2026-02-01"),
    ]


def test_csv_parquet_and_schema_agree(tmp_path):
    data = {name: [] for name in TABLES}
    data["texas_exemptions"] = [
        {
            "registration": "1",
            "name": 'A, "quoted" name',
            "effective": "2025-01-02",
            "large_project": True,
            "owners": ["One LLC", "Two LLC"],
            "occupants": [],
        }
    ]
    package = write_tables(tmp_path, data, load_source_register(), "2026-12-22")
    assert json.loads((tmp_path / "datapackage.json").read_text()) == package
    (spec,) = [r for r in package["resources"] if r["name"] == "texas_exemptions"]
    with (tmp_path / spec["path"]).open(newline="") as f:
        (row,) = csv.DictReader(f)
    assert list(row) == [c["name"] for c in spec["schema"]["fields"]]
    assert (row["name"], row["owners"]) == ('A, "quoted" name', "One LLC; Two LLC")
    con = duckdb.connect()
    found = con.sql(
        "select name, year(effective), large_project, occupants "
        f"from '{tmp_path / spec['parquet']}'"
    ).fetchall()
    assert found == [('A, "quoted" name', 2025, True, None)]
