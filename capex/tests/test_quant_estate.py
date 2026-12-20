import json
from pathlib import Path

from capex.quant_estate import (
    P5_CSP_1Y_USD_H,
    P5_ONDEMAND_USD_H,
    TARGET_UTIL,
    assert_quant_estate,
    build_quant_estate,
)

ROOT = Path(__file__).resolve().parents[1]


def _payload() -> dict:
    path = ROOT.parent / "content" / "capex" / "capex-map.json"
    return json.loads(path.read_text(encoding="utf-8"))


def test_quant_estate_chargeback_matches_total():
    estate = build_quant_estate(_payload())
    assert_quant_estate(estate)
    charged = sum(p["chargeback_usd"] for p in estate["pods"])
    assert abs(charged - estate["totals"]["monthly_usd"]) < 0.001


def test_reservation_breakeven_matches_list_prices():
    estate = build_quant_estate(_payload())
    be = estate["reservation"]["csp_1y_breakeven_util"]
    assert abs(be - (P5_CSP_1Y_USD_H / P5_ONDEMAND_USD_H)) < 1e-4
    assert estate["reservation"]["csp_1y_wins_at_target_util"] is (TARGET_UTIL >= be)


def test_supply_uses_it_mw_only():
    payload = _payload()
    estate = build_quant_estate(payload)
    planned = sum(
        float(s["mw_planned"] or 0)
        for s in payload["sites"]
        if s.get("mw_basis") != "facility" and s.get("mw_planned")
    )
    assert estate["supply"]["it_mw_planned"] == int(round(planned))
    assert estate["label"] == "modelled"
