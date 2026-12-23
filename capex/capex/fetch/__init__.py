from __future__ import annotations

from capex.fetch import aqueduct, census_c30, eia860m, epoch, pages, sec_xbrl, tdlr, texas_exempt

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
    keys = [only] if only else list(FETCHERS.keys())
    for key in keys:
        print(f"fetch: {key}")
        FETCHERS[key](refresh=refresh)