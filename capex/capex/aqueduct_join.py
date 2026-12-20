from __future__ import annotations

import csv
import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "water_stress.json"

STRESS_FROM_SCORE = (
    (0, "low"),
    (1, "low_medium"),
    (2, "medium_high"),
    (3, "high"),
    (4, "extremely_high"),
)

US_STATE_NAME = {
    "AL": "Alabama",
    "AK": "Alaska",
    "AZ": "Arizona",
    "AR": "Arkansas",
    "CA": "California",
    "CO": "Colorado",
    "CT": "Connecticut",
    "DE": "Delaware",
    "FL": "Florida",
    "GA": "Georgia",
    "HI": "Hawaii",
    "ID": "Idaho",
    "IL": "Illinois",
    "IN": "Indiana",
    "IA": "Iowa",
    "KS": "Kansas",
    "KY": "Kentucky",
    "LA": "Louisiana",
    "ME": "Maine",
    "MD": "Maryland",
    "MA": "Massachusetts",
    "MI": "Michigan",
    "MN": "Minnesota",
    "MS": "Mississippi",
    "MO": "Missouri",
    "MT": "Montana",
    "NE": "Nebraska",
    "NV": "Nevada",
    "NH": "New Hampshire",
    "NJ": "New Jersey",
    "NM": "New Mexico",
    "NY": "New York",
    "NC": "North Carolina",
    "ND": "North Dakota",
    "OH": "Ohio",
    "OK": "Oklahoma",
    "OR": "Oregon",
    "PA": "Pennsylvania",
    "RI": "Rhode Island",
    "SC": "South Carolina",
    "SD": "South Dakota",
    "TN": "Tennessee",
    "TX": "Texas",
    "UT": "Utah",
    "VT": "Vermont",
    "VA": "Virginia",
    "WA": "Washington",
    "WV": "West Virginia",
    "WI": "Wisconsin",
    "WY": "Wyoming",
    "DC": "District of Columbia",
}


def _score_to_stress(score: float) -> str:
    if score < 0 or score >= 9999:
        return "low"
    idx = min(int(score), len(STRESS_FROM_SCORE) - 1)
    return STRESS_FROM_SCORE[idx][1]


def _label_to_stress(label: str) -> str | None:
    low = label.lower()
    if "extremely high" in low:
        return "extremely_high"
    if low.startswith("high"):
        return "high"
    if "medium" in low and "high" in low:
        return "medium_high"
    if "low" in low and "medium" in low:
        return "low_medium"
    if "low" in low:
        return "low"
    return None


def _zip_csv_path(aqueduct_dir: Path) -> Path | None:
    zips = list(aqueduct_dir.glob("*.zip"))
    if not zips:
        return None
    return zips[0]


def _state_baselines(zip_path: Path) -> dict[str, str]:
    """Max baseline water stress among Aqueduct 4.0 watersheds per US state (gid_0 USA)."""
    name_key = "name_1"
    by_state: dict[str, list[float]] = {}
    with zipfile.ZipFile(zip_path) as zf:
        csv_name = next(
            n for n in zf.namelist() if n.endswith("Aqueduct40_baseline_annual_y2023m07d05.csv")
        )
        with zf.open(csv_name) as raw:
            text = (line.decode("utf-8", errors="replace") for line in raw)
            reader = csv.DictReader(text)
            for row in reader:
                if row.get("gid_0") != "USA":
                    continue
                st = row.get(name_key) or ""
                try:
                    score = float(row.get("bws_score") or -1)
                except ValueError:
                    continue
                by_state.setdefault(st, []).append(score)

    out: dict[str, str] = {}
    for st, scores in by_state.items():
        if not scores:
            continue
        mx = max(scores)
        out[st] = _score_to_stress(mx)
    return out


def attach_water_stress(sites: list[dict], aqueduct_dir: Path) -> None:
    if CACHE.is_file():
        cached = json.loads(CACHE.read_text(encoding="utf-8"))
        if cached and all(cached.get(s["id"]) for s in sites):
            for site in sites:
                site["water_stress"] = cached.get(site["id"])
            return

    skipped = aqueduct_dir / "SKIPPED"
    zip_path = _zip_csv_path(aqueduct_dir)
    if not zip_path or (skipped.is_file() and not zip_path):
        return

    try:
        state_baselines = _state_baselines(zip_path)
    except Exception as exc:
        print(f"aqueduct_join: {exc}")
        return

    result: dict[str, str | None] = {}
    for site in sites:
        st_name = US_STATE_NAME.get(site.get("state") or "")
        stress = state_baselines.get(st_name) if st_name else None
        site["water_stress"] = stress
        result[site["id"]] = stress

    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")