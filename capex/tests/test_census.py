from pathlib import Path

from capex.fetch.census_c30 import load_construction_spend


def test_privsatime_fixture_has_datacenter_rows():
    cache = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
    # fixture layout mirrors cache dir
    tmp = cache / "census_stub"
    tmp.mkdir(exist_ok=True)
    (tmp / "privsatime.xlsx").write_bytes((cache / "privsatime.xlsx").read_bytes())
    rows = load_construction_spend(tmp)
    assert len(rows) >= 12
    assert rows[-1]["usd_bn"] > 50