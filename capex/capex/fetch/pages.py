"""Crawl the pages that Epoch cites for each US campus: filings, permits, dockets, releases.

Rules: robots.txt decides (RFC 9309), one request at a time per host with a pause between
them, a page that says no is left alone, and nothing behind a login or paywall is tried.
Raw bytes stay in the git-ignored cache, so parsing can be rerun without fetching again.
"""

from __future__ import annotations

import csv
import hashlib
import json
import re
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlparse

import httpx

from capex.fetch.common import RAW, cache_dir, latest_cached_file, write_atomic
from capex.fetch.robots import Robots
from capex.fetch.sec_xbrl import sec_user_agent
from capex.source_norm import _canonical_url, is_social

USER_AGENT = "capex-source-check/1.0"
PAUSE_S = 2.0
MAX_PAUSE_S = 15.0
MAX_BYTES = 25 * 1024 * 1024
WORKERS = 8
RETRY_STATUS = {429, 500, 502, 503, 504}

# Not attempted, and why. The log keeps a row for each, so the gap is visible.
SKIP_HOSTS = {
    "x.com": "social",
    "twitter.com": "social",
    "www.linkedin.com": "social",
    "www.facebook.com": "social",
    "www.youtube.com": "social",
    "t.co": "social",
    "lnkd.in": "social",
    # Archive mirrors stand in for paywalled pages, and answer crawlers with a CAPTCHA.
    "archive.ph": "paywall",
    "archive.is": "paywall",
    "www.wsj.com": "paywall",
    "www.bloomberg.com": "paywall",
    "www.reuters.com": "paywall",
    "www.ft.com": "paywall",
    "www.nytimes.com": "paywall",
    "www.theinformation.com": "paywall",
    "drive.google.com": "viewer",
    "docs.google.com": "viewer",
}
# The SEC asks for a contact address with each request. No other site is sent one.
HOST_AGENTS = {"www.sec.gov": sec_user_agent}
CHALLENGE = re.compile(rb"just a moment\.\.\.|cf-chl-|captcha-delivery|px-captcha", re.I)


def epoch_links(cell: str) -> list[str]:
    links = re.findall(r"https?://[^\s\])>]+", cell or "")
    return list(dict.fromkeys(_canonical_url(u) for u in links))


def frontier(csv_path: Path) -> dict[str, list[str]]:
    """Unique URL -> campuses that cite it."""
    out: dict[str, list[str]] = {}
    with csv_path.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            if row.get("Country") == "United States":
                for url in epoch_links(row.get("Selected Sources") or ""):
                    out.setdefault(url, []).append(row["Name"])
    return out


def robots_for(client: httpx.Client, root: str, agent: str = USER_AGENT) -> Robots | None:
    """Rules for a host. No file means crawling is allowed; an unreachable one means it is not."""
    try:
        resp = client.get(f"{root}/robots.txt")
    except httpx.HTTPError:
        return None
    if resp.status_code >= 500:
        return None
    # A 403 or 404 here means "no rules published", and an HTML page is not a rule file.
    is_rules = resp.status_code == 200 and "html" not in resp.headers.get("content-type", "")
    return Robots(resp.text if is_rules else "", agent)


def _get(client: httpx.Client, url: str, headers: dict) -> tuple[httpx.Response, bytes, int]:
    """GET with a size cap, backing off when the server asks for it."""
    for attempt in range(1, 4):
        with client.stream("GET", url, headers=headers) as resp:
            if resp.status_code in RETRY_STATUS and attempt < 3:
                wait = resp.headers.get("retry-after", "")
                time.sleep(min(float(wait) if wait.isdigit() else 2.0**attempt, MAX_PAUSE_S))
                continue
            body = b""
            for chunk in resp.iter_bytes():
                body += chunk
                if len(body) > MAX_BYTES:
                    break
            return resp, body, attempt
    raise AssertionError("unreachable")


def _crawl_host(host_urls: list[str], known: dict[str, dict], dest: Path) -> list[dict]:
    parsed = urlparse(host_urls[0])
    root = f"{parsed.scheme}://{parsed.netloc}"
    rows: list[dict] = []
    agent = HOST_AGENTS.get(parsed.netloc, lambda: USER_AGENT)()
    with httpx.Client(
        timeout=30.0, follow_redirects=True, headers={"User-Agent": agent}
    ) as client:
        rules = robots_for(client, root, agent)
        delay = rules.delay if rules else None
        pause = min(max(float(delay or 0), PAUSE_S), MAX_PAUSE_S)
        for url in host_urls:
            row: dict = {"url": url, "host": parsed.netloc}
            rows.append(row)
            if rules is None:
                row["outcome"] = "unreachable"
                continue
            if not rules.allows(url):
                row["outcome"] = "robots"
                continue
            time.sleep(pause)
            old = known.get(url, {})
            headers = {}
            if old.get("file") and Path(old["file"]).is_file():
                if old.get("etag"):
                    headers["If-None-Match"] = old["etag"]
                if old.get("last_modified"):
                    headers["If-Modified-Since"] = old["last_modified"]
            row["fetched_at"] = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
            try:
                resp, body, attempts = _get(client, url, headers)
            except httpx.HTTPError as err:
                row.update(outcome="unreachable", error=type(err).__name__)
                continue
            row.update(status=resp.status_code, attempts=attempts)
            if resp.status_code == 304:
                row.update({**old, **row, "outcome": "fetched", "unchanged": True})
                continue
            if resp.status_code in (404, 410):
                row["outcome"] = "gone"
                continue
            if resp.status_code != 200 or CHALLENGE.search(body[:20000]):
                row["outcome"] = "refused"
                continue
            if len(body) > MAX_BYTES:
                row["outcome"] = "too_big"
                continue
            sha = hashlib.sha256(body).hexdigest()
            kind = "pdf" if body[:5] == b"%PDF-" else "html"
            path = dest / f"{sha[:16]}.{kind}"
            path.write_bytes(body)
            row.update(
                outcome="fetched",
                kind=kind,
                bytes=len(body),
                sha256=sha,
                etag=resp.headers.get("etag"),
                last_modified=resp.headers.get("last-modified"),
                unchanged=old.get("sha256") == sha,
                file=str(path),
            )
    return rows


def load_log() -> list[dict]:
    path = latest_cached_file("pages", "crawl.jsonl")
    if not path:
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def fetch(*, refresh: bool = False) -> Path:
    csv_path = latest_cached_file("epoch", "data_centers.csv")
    if not csv_path:
        raise SystemExit("No Epoch cache: run python -m capex fetch --only epoch")
    known = {} if refresh else {r["url"]: r for r in load_log()}
    dest = cache_dir("pages")
    cited = frontier(csv_path)
    rows: list[dict] = []
    by_host: dict[str, list[str]] = defaultdict(list)
    for url in cited:
        host = urlparse(url).netloc
        if is_social(url):
            rows.append({"url": url, "host": host, "outcome": "social"})
        elif host in SKIP_HOSTS:
            rows.append({"url": url, "host": host, "outcome": SKIP_HOSTS[host]})
        else:
            by_host[host].append(url)
    # Hosts run side by side; each host only ever sees one request at a time.
    lanes = sorted(by_host.values(), key=len, reverse=True)
    with ThreadPoolExecutor(WORKERS) as pool:
        for part in pool.map(lambda urls: _crawl_host(urls, known, dest), lanes):
            rows.extend(part)
    for row in rows:
        row["campuses"] = cited[row["url"]]
    rows.sort(key=lambda r: r["url"])
    if not any(r["outcome"] == "fetched" for r in rows):
        raise SystemExit("pages: nothing could be fetched")
    write_atomic(dest / "crawl.jsonl", "".join(json.dumps(r) + "\n" for r in rows).encode())
    print(f"pages: {len(rows)} cited, {sum(r['outcome'] == 'fetched' for r in rows)} fetched")
    return RAW / "pages"
