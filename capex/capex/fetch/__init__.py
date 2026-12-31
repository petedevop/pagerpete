from __future__ import annotations

import json
from datetime import UTC, datetime

from capex.fetch import aqueduct, census_c30, eia860m, epoch, pages, sec_xbrl, tdlr, texas_exempt
from capex.fetch.common import RAW, write_atomic

FETCHERS = {
    "epoch": epoch.fetch,
    "eia860m": eia860m.fetch,
    "census_c30": census_c30.fetch,
    "sec_xbrl": sec_xbrl.fetch,
    "aqueduct": aqueduct.fetch,
    "pages": pages.fetch,
    "tdlr": tdlr.fetch,
    "texas_exempt": texas_exempt.fetch,
}


def run_fetch(*, refresh: bool = False, only: str | None = None) -> None:
    """One source failing doesn't stop the rest: the build uses its last good download."""
    keys = [only] if only else list(FETCHERS.keys())
    path = RAW / "fetch-status.json"
    status = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    failed = []
    for key in keys:
        print(f"fetch: {key}")
        error = None
        try:
            FETCHERS[key](refresh=refresh)
        except (Exception, SystemExit) as exc:  # fetchers also stop with SystemExit
            error = f"{type(exc).__name__}: {exc}"
            failed.append(key)
        at = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        status[key] = {"at": at, "ok": error is None, "error": error}
        write_atomic(path, (json.dumps(status, indent=1) + "\n").encode())
    for key in keys:
        print(f"  {key}: {'ok' if status[key]['ok'] else status[key]['error']}")
    if "epoch" in failed:
        raise SystemExit("fetch: Epoch failed")
