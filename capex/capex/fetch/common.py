from __future__ import annotations

import hashlib
from datetime import UTC, datetime
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"


def today_stamp() -> str:
    """UTC, like the sources: Epoch rolls its "current" figures over at midnight UTC."""
    return datetime.now(UTC).date().isoformat()


def cache_dir(source: str, stamp: str | None = None) -> Path:
    d = RAW / source / (stamp or today_stamp())
    d.mkdir(parents=True, exist_ok=True)
    return d


def latest_cached_file(source: str, pattern: str) -> Path | None:
    base = RAW / source
    if not base.is_dir():
        return None
    dirs = sorted([p for p in base.iterdir() if p.is_dir()], reverse=True)
    for d in dirs:
        matches = sorted(d.glob(pattern))
        if matches:
            return matches[-1]
    return None


def write_atomic(dest: Path, data: bytes) -> None:
    """All of it or nothing, so a later run never picks up half a file."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_name(dest.name + ".part")
    part.write_bytes(data)
    part.replace(dest)


def download(
    url: str,
    dest: Path,
    *,
    refresh: bool = False,
    headers: dict[str, str] | None = None,
) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and not refresh:
        return dest
    with httpx.Client(timeout=120.0, follow_redirects=True, headers=headers or {}) as client:
        resp = client.get(url)
        resp.raise_for_status()
        if not resp.content:
            raise httpx.HTTPError(f"empty response from {url}")
        write_atomic(dest, resp.content)
    return dest


def file_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:16]