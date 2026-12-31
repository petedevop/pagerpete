from __future__ import annotations

import re
from collections.abc import Iterable

from capex.geo import haversine_km

# The same kinds as TROUBLE_KINDS in public/js/capex-model.js.
TROUBLE_KINDS = frozenset({"pause", "force_majeure", "delay", "cancel"})


def troubled(site: dict) -> bool:
    return any(f.get("kind") in TROUBLE_KINDS for f in site.get("flags") or [])


def _norm_name(name: str) -> str:
    s = name.lower()
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _operator(site: dict) -> str:
    return _norm_name(str(site.get("operator") or ""))


def merge_sites(
    epoch_sites: list[dict],
    curated_sites: list[dict],
    *,
    radius_km: float = 25.0,
) -> tuple[list[dict], list[str]]:
    """Curated wins on conflict; match by normalised name or proximity + operator."""
    log: list[str] = []
    by_id: dict[str, dict] = {}
    for site in epoch_sites:
        by_id[site["id"]] = site

    curated_only: list[dict] = []
    for cur in curated_sites:
        cur_id = cur["id"]
        match_id: str | None = None
        wanted = _norm_name(cur.get("match") or cur.get("name", ""))
        for sid, ep in by_id.items():
            if _norm_name(ep.get("name", "")) == wanted:
                match_id = sid
                break
        if match_id is None and cur.get("lat") is not None:
            for sid, ep in by_id.items():
                if _operator(ep) != _operator(cur) or not _operator(cur):
                    continue
                d = haversine_km(
                    float(ep["lat"]),
                    float(ep["lon"]),
                    float(cur["lat"]),
                    float(cur["lon"]),
                )
                if d <= radius_km:
                    match_id = sid
                    break

        if match_id:
            merged = dict(by_id[match_id])
            for key, val in cur.items():
                if key in ("sources", "match"):
                    continue
                if val is None:
                    continue
                if isinstance(val, list) and not val:
                    continue
                merged[key] = val
            if cur.get("sources"):
                merged_sources = list(dict.fromkeys([*merged.get("sources", []), *cur["sources"]]))
                merged["sources"] = merged_sources
            log.append(f"merge: {match_id} <- curated {cur_id} ({cur.get('name')})")
            if match_id != cur_id:
                del by_id[match_id]
                merged["id"] = cur_id
            by_id[merged["id"]] = merged
        else:
            curated_only.append(cur)
            by_id[cur_id] = cur
            if cur.get("lat") is None:
                raise ValueError(f"curated site {cur_id} matches no Epoch campus")
            log.append(f"add curated: {cur_id} ({cur.get('name')})")

    return list(by_id.values()), log


def apply_flags(sites: list[dict], flags_by_site: dict[str, list[dict]]) -> None:
    for site in sites:
        extra = flags_by_site.get(site["id"], [])
        if not extra:
            continue
        existing = list(site.get("flags") or [])
        seen = {(f.get("date"), f.get("kind"), f.get("text")) for f in existing}
        for f in extra:
            key = (f.get("date"), f.get("kind"), f.get("text"))
            if key not in seen:
                existing.append(f)
                seen.add(key)
        site["flags"] = existing


def tickers_for_site(site: dict, ticker_map: dict) -> list[str]:
    tickers: list[str] = []
    op = str(site.get("operator") or "")
    for name, meta in ticker_map.items():
        if name.lower() in op.lower() and meta.get("ticker"):
            tickers.append(meta["ticker"])
    for tenant in site.get("tenants") or []:
        for name, meta in ticker_map.items():
            if name.lower() in str(tenant).lower() and meta.get("ticker"):
                tickers.append(meta["ticker"])
    return sorted(set(tickers))


def _source_url(site: dict) -> str | None:
    for u in site.get("sources") or []:
        if isinstance(u, str) and u.startswith("http"):
            return u
    return None


def iter_changes(
    old_sites: dict[str, dict],
    new_sites: dict[str, dict],
    *,
    as_of: str,
    generated_at: str,
) -> Iterable[dict]:
    old_ids = set(old_sites)
    new_ids = set(new_sites)
    for sid in sorted(new_ids - old_ids):
        n = new_sites[sid]
        yield {
            "site": sid,
            "field": "site",
            "prev": None,
            "next": "added",
            "from": None,
            "to": "added",
            "as_of_date": as_of,
            "known_at": generated_at,
            "source_url": _source_url(n),
        }
    for sid in sorted(old_ids - new_ids):
        yield {
            "site": sid,
            "field": "site",
            "prev": "present",
            "next": "removed",
            "from": "present",
            "to": "removed",
            "as_of_date": as_of,
            "known_at": generated_at,
            "source_url": None,
        }
    track = ("status", "mw_planned", "mw_operating", "capex_usd_bn", "water_stress", "capex_scope")
    for sid in sorted(old_ids & new_ids):
        o, n = old_sites[sid], new_sites[sid]
        src = _source_url(n)
        for field in track:
            if o.get(field) != n.get(field):
                prev, nxt = o.get(field), n.get(field)
                yield {
                    "site": sid,
                    "field": field,
                    "prev": prev,
                    "next": nxt,
                    "from": prev,
                    "to": nxt,
                    "as_of_date": as_of,
                    "known_at": generated_at,
                    "source_url": src,
                }
        old_flags = {(f.get("date"), f.get("kind")) for f in o.get("flags") or []}
        new_flags = {(f.get("date"), f.get("kind")) for f in n.get("flags") or []}
        if new_flags - old_flags:
            yield {
                "site": sid,
                "field": "flags",
                "prev": len(old_flags),
                "next": len(new_flags),
                "from": len(old_flags),
                "to": len(new_flags),
                "as_of_date": as_of,
                "known_at": generated_at,
                "source_url": src,
            }