"""Normalise per-site source URL lists (dedupe, drop stubs, stable ordering)."""
from __future__ import annotations

from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

EPOCH_CATALOG = "https://epoch.ai/data/data-centers"

_STRIP_QUERY_KEYS = frozenset(
    {"utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid"}
)


def _canonical_url(url: str) -> str:
    u = url.strip().rstrip(".,)")
    parsed = urlparse(u)
    if not parsed.scheme:
        return u
    # Drop tracking query params; keep Google Drive ?id= via path.
    qs = parse_qs(parsed.query, keep_blank_values=False)
    for key in list(qs.keys()):
        if key.lower() in _STRIP_QUERY_KEYS:
            del qs[key]
    if "usp" in qs and parsed.netloc.endswith("google.com"):
        del qs["usp"]
    query = urlencode({k: v[0] for k, v in qs.items() if v}, doseq=False)
    path = parsed.path or "/"
    if path.endswith("/") and path != "/":
        path = path.rstrip("/")
    return urlunparse((parsed.scheme, parsed.netloc.lower(), path, "", query, ""))


# Social posts are not evidence for a row. They only ever appear as flags, marked unverified.
SOCIAL_HOSTS = ("linkedin.com", "x.com", "twitter.com", "facebook.com", "t.co", "lnkd.in")


def is_social(url: str) -> bool:
    """True for a social post, or an archived copy of one."""
    host = urlparse(url[url.rfind("http") :]).netloc.lower()
    return any(host == h or host.endswith(f".{h}") for h in SOCIAL_HOSTS)


def _is_useless(url: str) -> bool:
    if url == EPOCH_CATALOG:
        return False
    if not url.startswith("http"):
        return True
    parsed = urlparse(url)
    if parsed.fragment and not parsed.path.strip("/"):
        return True
    if parsed.path.rstrip("/") == "" and parsed.fragment:
        return True
    # Nominatim-style stub (only a # fragment anchor)
    if url.rstrip().endswith("#"):
        return True
    return False


def _source_rank(token: str) -> tuple[int, str]:
    if token == "epoch" or EPOCH_CATALOG in token:
        return (0, token)
    host = urlparse(token).netloc if token.startswith("http") else ""
    if host.endswith(".gov"):
        return (1, token)
    if "sec.gov" in host or host.startswith("investors.") or host.startswith("ir."):
        return (2, token)
    if "reuters.com" in host or "wsj.com" in host or "bloomberg.com" in host:
        return (4, token)
    if "google.com" in host and "/file/d/" in token:
        return (5, token)
    return (6, token)


def normalize_site_sources(sources: list | None) -> list[str]:
    """Return deduped sources: epoch catalogue first, then primary URLs by trust tier."""
    raw: list[str] = []
    for item in sources or []:
        if not isinstance(item, str):
            continue
        s = item.strip()
        if not s:
            continue
        if s == "epoch":
            raw.append("epoch")
        elif s.startswith("http"):
            raw.append(_canonical_url(s))

    if not raw:
        return ["epoch"]

    seen: set[str] = set()
    epoch_hit = False
    urls: list[str] = []
    for s in raw:
        if s == "epoch":
            epoch_hit = True
            continue
        if _is_useless(s) or is_social(s):
            continue
        key = s.lower()
        if key in seen:
            continue
        seen.add(key)
        urls.append(s)

    urls.sort(key=_source_rank)
    out: list[str] = []
    if epoch_hit:
        out.append("epoch")
    out.extend(urls)
    if not out:
        out = ["epoch"]
    return out[:8]


def primary_source_url(sources: list[str]) -> str:
    for u in sources:
        if u.startswith("http") and not _is_useless(u):
            return u
    return EPOCH_CATALOG