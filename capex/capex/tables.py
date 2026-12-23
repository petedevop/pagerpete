"""Every dataset as a typed table: CSV, Parquet and a Frictionless schema that describes both."""

from __future__ import annotations

import csv
import hashlib
import json
from collections.abc import Callable
from datetime import date
from pathlib import Path

# type -> how a CSV value is written. Lists are joined, because a spreadsheet has no lists.
TYPES = ("string", "integer", "number", "boolean", "date", "list")
Column = tuple[str, str, str]  # name, type, description

TABLES: dict[str, dict] = {
    "campuses": {
        "title": "Campuses",
        "grain": "One row per AI data centre campus",
        "about": "Every US campus Epoch tracks, placed, cleaned and tied to listed companies.",
        "sources": ["epoch"],
        "columns": [
            ("name", "string", "Campus name"),
            ("id", "string", "Our id. Joins to the other tables"),
            ("operator", "string", "Who runs it"),
            ("tenants", "list", "Who uses it"),
            ("tickers", "list", "Listed companies involved"),
            ("state", "string", "US state"),
            ("status", "string", "announced, construction, operating or cancelled"),
            ("mw_operating", "integer", "Megawatts live today"),
            ("mw_planned", "integer", "Megawatts at full build-out"),
            ("capex_usd_bn", "number", "Spent to date, USD billions, modelled by Epoch"),
            ("first_power", "string", "Month the first power went live"),
            ("lat", "number", "Latitude"),
            ("lon", "number", "Longitude"),
            ("url", "string", "Main source"),
        ],
    },
    "texas_filings": {
        "title": "Texas Building Filings",
        "grain": "One row per data centre filing. A building can have two: shell, then fit-out",
        "about": "Cost, floor area and dates for each building, filed with the state.",
        "sources": ["tdlr", "texas_exempt"],
        "columns": [
            ("number", "string", "State project number"),
            ("registered", "date", "Day it was filed"),
            ("project", "string", "Project name, often a codename"),
            ("building", "string", "Building name"),
            ("owner", "string", "Owner on the filing, if a company"),
            ("occupant", "string", "Occupant, from the tax register"),
            ("city", "string", "Town"),
            ("county", "string", "County"),
            ("usd", "integer", "Estimated cost, USD, as filed"),
            ("sqft", "integer", "Floor area, square feet"),
            ("usd_per_sqft", "integer", "Cost over floor area"),
            ("mw", "number", "Megawatts, where the filing states them"),
            ("start", "date", "Planned start"),
            ("finish", "date", "Planned finish"),
            ("status", "string", "The state's status"),
            ("designer", "string", "Design firm"),
            ("known_by", "string", "What proves it: name, scope, owner, register or other filing"),
            ("cost_problem", "string", "Why the cost is left out of totals"),
            ("site", "string", "Matching campus id"),
            ("url", "string", "The filing"),
        ],
    },
    "texas_exemptions": {
        "title": "Texas Tax Register",
        "grain": "One row per registered data centre",
        "about": "Who owns, occupies and operates each site exempt from Texas sales tax.",
        "sources": ["texas_exempt"],
        "columns": [
            ("registration", "string", "State registration number"),
            ("name", "string", "Data centre name or codename"),
            ("effective", "date", "Exemption start"),
            ("large_project", "boolean", "On the large project list"),
            ("owners", "list", "Owners"),
            ("occupants", "list", "Occupants"),
            ("operators", "list", "Operators"),
            ("ends", "date", "Exemption end, if set"),
        ],
    },
    "generators": {
        "title": "New Power Plants",
        "grain": "One row per proposed generator",
        "about": "Every generator proposed in the US, with its distance to the nearest campus.",
        "sources": ["eia860m"],
        "columns": [
            ("plant", "string", "Plant name"),
            ("owner", "string", "Owner"),
            ("state", "string", "US state"),
            ("county", "string", "County"),
            ("grid", "string", "Balancing authority"),
            ("technology", "string", "Technology"),
            ("mw", "number", "Nameplate megawatts"),
            ("status_code", "string", "EIA status code"),
            ("status", "string", "What the code means"),
            ("online", "string", "Planned month of operation"),
            ("nearest_site", "string", "Nearest campus id"),
            ("km_to_site", "number", "Kilometres to it"),
            ("lat", "number", "Latitude"),
            ("lon", "number", "Longitude"),
            ("plant_id", "integer", "EIA plant id"),
            ("generator_id", "string", "EIA generator id"),
        ],
    },
    "company_facts": {
        "title": "Company Filings",
        "grain": "One row per figure, per period, per revision",
        "about": "Point in time. Shows what was public on any day, restatements included.",
        "sources": ["sec_xbrl"],
        "columns": [
            ("ticker", "string", "Ticker"),
            ("measure", "string", "Our name for the figure"),
            ("period_start", "date", "Period start. Empty for a balance"),
            ("period_end", "date", "Period end"),
            ("usd", "integer", "Value, USD"),
            ("known_on", "date", "Day it was filed. Filter on this in a backtest"),
            ("revision", "integer", "0 as first reported, then 1, 2 for each change"),
            ("form", "string", "SEC form"),
            ("tag", "string", "XBRL tag the company used"),
            ("cik", "string", "SEC company id"),
            ("accession", "string", "SEC filing id"),
            ("url", "string", "The filing"),
        ],
    },
    "construction_spend": {
        "title": "Construction Spending",
        "grain": "One row per month",
        "about": "Private US data centre construction, at a seasonally adjusted annual rate.",
        "sources": ["census_c30"],
        "columns": [
            ("month", "string", "Month"),
            ("usd_bn", "number", "USD billions, annual rate"),
        ],
    },
    "documents": {
        "title": "Crawled Documents",
        "grain": "One row per cited document",
        "about": "What the crawler asked for, what came back, and what it found inside.",
        "sources": ["epoch"],
        "columns": [
            ("url", "string", "Address. Social posts by host only"),
            ("outcome", "string", "read, or why not"),
            ("campuses", "list", "Campuses that cite it"),
            ("kind", "string", "html or pdf"),
            ("status", "integer", "HTTP status"),
            ("bytes", "integer", "Size"),
            ("date", "date", "Date on the document"),
            ("fetched_at", "string", "When it was fetched, UTC"),
            ("sha256", "string", "Hash of the file, first 16 characters"),
        ],
    },
    "changes": {
        "title": "Change History",
        "grain": "One row per changed field",
        "about": "Every campus field that moved from one published run to the next.",
        "sources": ["epoch"],
        "columns": [
            ("site", "string", "Campus id"),
            ("field", "string", "Field, or site when a campus was added"),
            ("prev", "string", "Before"),
            ("next", "string", "After"),
            ("as_of_date", "date", "Date of the run"),
            ("known_at", "string", "When the change was recorded, UTC"),
        ],
    },
}


def _cell(value, kind: str):
    if value is None or value == "" or value == []:
        return None
    if kind == "list":
        return "; ".join(str(v) for v in value) if isinstance(value, list) else str(value)
    casts: dict[str, Callable] = {"integer": int, "number": float, "boolean": bool, "string": str}
    return casts[kind](value) if kind in casts else value


def _rows(name: str, rows: list[dict]) -> list[list]:
    columns: list[Column] = TABLES[name]["columns"]
    return [[_cell(row.get(c), kind) for c, kind, _ in columns] for row in rows]


def _write_csv(path: Path, columns: list[Column], rows: list[list]) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        out = csv.writer(f, lineterminator="\n")
        out.writerow([c for c, _, _ in columns])
        for row in rows:
            out.writerow(
                [str(v).lower() if isinstance(v, bool) else "" if v is None else v for v in row]
            )


def _write_parquet(path: Path, name: str, rows: list[list], as_of: str) -> None:
    import pyarrow as pa
    import pyarrow.parquet as pq

    arrow = {
        "integer": pa.int64(),
        "number": pa.float64(),
        "boolean": pa.bool_(),
        "date": pa.date32(),
    }
    spec = TABLES[name]
    columns: list[Column] = spec["columns"]
    fields, arrays = [], []
    for i, (column, kind, about) in enumerate(columns):
        values = [row[i] for row in rows]
        if kind == "date":
            values = [date.fromisoformat(v) if v else None for v in values]
        dtype = arrow.get(kind, pa.string())
        fields.append(pa.field(column, dtype, metadata={"description": about}))
        arrays.append(pa.array(values, type=dtype))
    schema = pa.schema(fields, metadata={"grain": spec["grain"], "as_of": as_of})
    pq.write_table(pa.Table.from_arrays(arrays, schema=schema), path, compression="zstd")


def write_tables(dest: Path, data: dict[str, list[dict]], sources: list[dict], as_of: str) -> dict:
    """Write every table and the catalogue. The catalogue is a valid Frictionless data package."""
    dest.mkdir(parents=True, exist_ok=True)
    by_id = {s["id"]: s for s in sources}
    resources = []
    for name, spec in TABLES.items():
        rows = _rows(name, data[name])
        csv_path, parquet_path = dest / f"{name}.csv", dest / f"{name}.parquet"
        _write_csv(csv_path, spec["columns"], rows)
        _write_parquet(parquet_path, name, rows, as_of)
        resources.append(
            {
                "name": name,
                "title": spec["title"],
                "description": spec["about"],
                "grain": spec["grain"],
                "path": csv_path.name,
                "parquet": parquet_path.name,
                "format": "csv",
                "mediatype": "text/csv",
                "encoding": "utf-8",
                "rows": len(rows),
                "bytes": csv_path.stat().st_size,
                "hash": "sha256:" + hashlib.sha256(csv_path.read_bytes()).hexdigest(),
                "sources": [
                    {"title": by_id[s]["name"], "path": by_id[s]["url"]} for s in spec["sources"]
                ],
                "schema": {
                    "fields": [
                        {
                            "name": c,
                            "type": "string" if kind == "list" else kind,
                            "description": about,
                        }
                        for c, kind, about in spec["columns"]
                    ],
                    "missingValues": [""],
                },
            }
        )
    package = {
        "profile": "tabular-data-package",
        "name": "us-ai-data-centres",
        "title": "US AI Data Centres",
        "created": as_of,
        "resources": resources,
        "source_register": sources,
    }
    (dest / "datapackage.json").write_text(
        json.dumps(package, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    return package
