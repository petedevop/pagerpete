from __future__ import annotations

from urllib.parse import urlsplit

_SHARED_SUFFIXES = (
    "github.io",
    "wordpress.com",
    "wixsite.com",
    "squarespace.com",
    "linkedin.com",
    "facebook.com",
)


def strip_www(host: str) -> str:
    return host[4:] if host.lower().startswith("www.") else host


def company_domain(website: str) -> str | None:
    """Best-effort registrable host for a firm's own website."""
    raw = (website or "").strip()
    if not raw:
        return None
    if "://" not in raw:
        raw = f"https://{raw}"
    host = (urlsplit(raw).hostname or "").lower()
    if not host or host in {"localhost", "example.com"}:
        return None
    host = strip_www(host)
    if any(host == s or host.endswith(f".{s}") for s in _SHARED_SUFFIXES):
        return None
    return host