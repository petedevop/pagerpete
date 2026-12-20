from __future__ import annotations

from collections.abc import Callable
from typing import Any

from leads.sources import sec_ia_firm_feed

FetchFn = Callable[..., list[Any]]

_SOURCES: dict[str, tuple[FetchFn, Callable[[], dict[str, Any]]]] = {
    sec_ia_firm_feed.SOURCE_ID: (sec_ia_firm_feed.fetch_leads, sec_ia_firm_feed.source_meta),
}

SOURCE_IDS = tuple(_SOURCES.keys())


def get_source(source_id: str) -> tuple[FetchFn, Callable[[], dict[str, Any]]]:
    try:
        return _SOURCES[source_id]
    except KeyError as exc:
        known = ", ".join(SOURCE_IDS)
        raise SystemExit(f"unknown source {source_id!r} (known: {known})") from exc