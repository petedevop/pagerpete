from __future__ import annotations

import json
from pathlib import Path

import jsonschema

from capex.geo import in_us
from capex.quant_estate import assert_quant_estate

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / "schema" / "capex-map.v2.json"
MAX_BYTES = 150 * 1024

TRACKED_CHANGE_FIELDS = {"status", "mw_planned", "mw_operating", "capex_usd_bn", "flags"}


def load_schema() -> dict:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def validate_payload(data: dict) -> None:
    jsonschema.validate(data, load_schema())
    ids = set()
    for site in data.get("sites", []):
        sid = site["id"]
        if sid in ids:
            raise ValueError(f"duplicate site id: {sid}")
        ids.add(sid)
        if not site.get("sources"):
            raise ValueError(f"site {sid} has empty sources")
        lat, lon = site.get("lat"), site.get("lon")
        if lat is None or lon is None:
            raise ValueError(f"site {sid} missing coordinates")
        if not in_us(float(lat), float(lon)):
            raise ValueError(f"site {sid} coordinates outside US bounds")
    estate = data.get("quant_estate")
    if not estate:
        raise ValueError("quant_estate missing")
    assert_quant_estate(estate)
    raw = json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    if len(raw) > MAX_BYTES:
        raise ValueError(f"JSON size {len(raw)} exceeds {MAX_BYTES} bytes")


def validate_file(path: Path) -> None:
    data = json.loads(path.read_text(encoding="utf-8"))
    validate_payload(data)