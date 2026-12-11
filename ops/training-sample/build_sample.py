#!/usr/bin/env python3
"""Build the public /training-data/ sample: Kubernetes concept docs (CC BY 4.0).

A small, honest run of the pipeline the page describes, standard library only:

  source     sitemap -> /docs/concepts/ URLs; robots.txt and AI opt-out checks per URL
  extract    Docsy .td-content -> Markdown-ish text (headings, lists, fenced code)
  filter     English check + Gopher-style heuristics (thresholds below)
  dedup      exact (sha256 of normalised text) + MinHash LSH (5-word shingles,
             112 permutations, 14 bands x 8 rows, about 0.75 Jaccard)
  score      heuristic quality score (a stand-in for a trained classifier),
             with the raw filter signals kept on every row
  enrich     docs version, feature-gate stages, upstream commit, code languages,
             API objects, glossary terms, outline; leakage-safe split by cluster
  protect    email, public IPv4, phone and secret masking
  deliver    JSONL + funnel report + data card + Croissant metadata

Usage: python3 ops/training-sample/build_sample.py [--limit 40]
Writes to public/training-data/sample/. Polite: one request every 2 seconds.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import ipaddress
import json
import random
import re
import time
import urllib.request
import urllib.robotparser
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree

SITE = "https://kubernetes.io"
SECTION = "/docs/concepts/"
UA = "Mozilla/5.0 (compatible; sample-docs-crawler/0.1)"
AI_AGENTS = ["GPTBot", "ClaudeBot", "CCBot", "Google-Extended", "anthropic-ai"]
DELAY_S = 2.0
PIPELINE_VERSION = "sample-1.1"
LICENSE = "CC-BY-4.0"
ATTRIBUTION = "Kubernetes Documentation, (c) The Kubernetes Authors, CC BY 4.0"
OUT = Path(__file__).resolve().parents[2] / "public" / "training-data" / "sample"
FILE = "kubernetes-concepts-sample.jsonl"

# Gopher-style heuristic thresholds (Rae et al. 2021, adapted for technical docs).
MIN_WORDS, MAX_WORDS = 150, 100_000
MEAN_WORD_LEN = (3.0, 10.0)
MAX_SYMBOL_RATIO = 0.10  # '#' and '...' per word, outside code fences
MAX_DUP_LINE_FRAC = 0.30
MIN_ALPHA_WORD_FRAC = 0.70  # Gopher uses 0.8 for prose; docs carry code
MIN_EN_STOPWORD_FRAC = 0.08

STOPWORDS = set(
    "the of and to a in is that for it as with be on this are by or an you can from at "
    "your not if which when each its use used using will has have more than these other".split()
)


# ---------------------------------------------------------------- fetch


def fetch(url: str) -> tuple[str, dict[str, str]]:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        body = r.read().decode("utf-8", "replace")
        return body, {k.lower(): v for k, v in r.headers.items()}


def concept_urls(limit: int) -> list[str]:
    xml, _ = fetch(f"{SITE}/en/sitemap.xml")
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = [e.text or "" for e in ElementTree.fromstring(xml).findall(".//s:loc", ns)]
    urls = sorted({u for u in locs if u.startswith(SITE + SECTION) and u != SITE + SECTION})
    return urls[:limit]


# ---------------------------------------------------------------- extract


class DocsyText(HTMLParser):
    """Text of <div class="td-content">, keeping headings, lists and code fences."""

    BLOCK = {"p", "div", "section", "table", "blockquote", "dl", "dt", "dd"}
    SKIP = {"script", "style", "nav", "svg", "button", "form"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.depth = 0  # div depth inside .td-content, 0 = outside
        self.skip = 0
        self.pre = 0
        self.title = ""
        self.in_h1 = False
        self.out: list[str] = []
        self.fence_at = -1
        self.code_langs: list[str] = []

    def handle_starttag(self, tag, attrs):
        cls = dict(attrs).get("class") or ""
        if self.depth == 0:
            if tag == "div" and "td-content" in cls.split():
                self.depth = 1
            return
        if tag == "div":
            self.depth += 1
        if tag in self.SKIP or "pageinfo" in cls or "feedback" in cls or "td-page-meta" in cls:
            self.skip += 1 if tag not in {"br", "img"} else 0
            if tag == "div":
                self._skip_div_depth = self.depth
            return
        if self.skip:
            return
        if tag == "pre":
            self.pre += 1
            self.fence_at = len(self.out)
            self.out.append("\n\n```\n")
            self.code_langs.append("plain")
        elif tag == "code" and self.pre and self.fence_at >= 0:
            m = re.search(r"\blanguage-(\w+)", cls)
            if m:
                self.out[self.fence_at] = f"\n\n```{m.group(1)}\n"
                self.code_langs[-1] = m.group(1)
            self.fence_at = -1
        elif tag in {"h1", "h2", "h3", "h4"} and not self.pre:
            self.out.append("\n\n" + "#" * int(tag[1]) + " ")
            self.in_h1 = tag == "h1"
        elif tag == "li" and not self.pre:
            self.out.append("\n- ")
        elif tag == "tr" and not self.pre:
            self.cells = 0
            self.out.append("\n|")
        elif tag in {"td", "th"} and not self.pre:
            self.out.append(" ")
        elif tag == "br":
            self.out.append("\n")
        elif tag in self.BLOCK and not self.pre:
            self.out.append("\n\n")

    def handle_endtag(self, tag):
        if self.depth == 0:
            return
        if self.skip:
            if tag in self.SKIP or (tag == "div" and getattr(self, "_skip_div_depth", -1) == self.depth):
                self.skip -= 1
            if tag == "div":
                self.depth -= 1
            return
        if tag == "div":
            self.depth -= 1
        if tag == "pre":
            self.pre -= 1
            self.out.append("\n```\n\n")
        elif tag in {"h1", "h2", "h3", "h4"}:
            self.in_h1 = False
            self.out.append("\n\n")
        elif tag in {"td", "th"} and not self.pre:
            self.cells = getattr(self, "cells", 0) + 1
            self.out.append(" |")
        elif tag == "thead" and not self.pre:
            self.out.append("\n|" + "---|" * max(getattr(self, "cells", 1), 1))

    def handle_data(self, data):
        if self.depth == 0 or self.skip:
            return
        if self.in_h1:
            self.title += data
        self.out.append(data if self.pre else re.sub(r"\s+", " ", data))

    def text(self) -> str:
        raw = "".join(self.out)
        lines = [ln.rstrip() for ln in raw.split("\n")]
        text = "\n".join(lines)
        text = re.split(r"\n#{1,4} Feedback\s*(\n|$)", text)[0]
        text = re.sub(r"\n{3,}", "\n\n", text)
        text = re.sub(r"[ \t]+\n", "\n", text)
        return text.strip()


# ---------------------------------------------------------------- filter


def prose(text: str) -> str:
    return re.sub(r"```.*?```", " ", text, flags=re.S)


def heuristics(text: str) -> tuple[bool, str, dict]:
    words = text.split()
    pw = prose(text).split()
    lines = [ln for ln in text.split("\n") if ln.strip()]
    n = len(words)
    stats = {
        "word_count": n,
        "mean_word_len": round(sum(map(len, pw)) / max(len(pw), 1), 2),
        "symbol_ratio": round(sum(w.count("#") + w.count("...") for w in pw) / max(len(pw), 1), 3),
        "dup_line_frac": round(1 - len(set(lines)) / max(len(lines), 1), 3),
        "alpha_word_frac": round(sum(bool(re.search(r"[A-Za-z]", w)) for w in words) / max(n, 1), 3),
        "en_stopword_frac": round(sum(w.lower().strip(".,:;()") in STOPWORDS for w in pw) / max(len(pw), 1), 3),
    }
    checks = [
        (stats["en_stopword_frac"] >= MIN_EN_STOPWORD_FRAC, "not English"),
        (MIN_WORDS <= n <= MAX_WORDS, "word count"),
        (MEAN_WORD_LEN[0] <= stats["mean_word_len"] <= MEAN_WORD_LEN[1], "mean word length"),
        (stats["symbol_ratio"] <= MAX_SYMBOL_RATIO, "symbol ratio"),
        (stats["dup_line_frac"] <= MAX_DUP_LINE_FRAC, "duplicate lines"),
        (stats["alpha_word_frac"] >= MIN_ALPHA_WORD_FRAC, "alphabetic words"),
    ]
    for ok, why in checks:
        if not ok:
            return False, why, stats
    return True, "", stats


# ---------------------------------------------------------------- dedup

PRIME = (1 << 61) - 1
rng = random.Random(42)
PERMS = [(rng.randrange(1, PRIME), rng.randrange(0, PRIME)) for _ in range(112)]
BANDS, ROWS = 14, 8


def minhash(text: str) -> list[int]:
    toks = re.findall(r"\w+", text.lower())
    shingles = {" ".join(toks[i : i + 5]) for i in range(max(len(toks) - 4, 1))}
    hs = [int.from_bytes(hashlib.blake2b(s.encode(), digest_size=8).digest(), "big") for s in shingles]
    return [min((a * h + b) % PRIME for h in hs) for a, b in PERMS]


def lsh_clusters(sigs: list[list[int]]) -> list[int]:
    parent = list(range(len(sigs)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for b in range(BANDS):
        buckets: dict[tuple, int] = {}
        for i, sig in enumerate(sigs):
            key = tuple(sig[b * ROWS : (b + 1) * ROWS])
            if key in buckets:
                parent[find(i)] = find(buckets[key])
            else:
                buckets[key] = i
    return [find(i) for i in range(len(sigs))]


# ---------------------------------------------------------------- score

def quality(text: str, stats: dict) -> float:
    """Heuristic 0-1 score: structure, prose share and sentence shape. Not a classifier."""
    p = prose(text)
    sentences = re.findall(r"[^.!?]+[.!?]", p)
    mean_sent = sum(len(s.split()) for s in sentences) / max(len(sentences), 1)
    headings = len(re.findall(r"^#{2,4} ", text, flags=re.M))
    prose_share = len(p.split()) / max(stats["word_count"], 1)
    s = 0.0
    s += 0.30 * min(stats["word_count"] / 1200, 1.0)
    s += 0.25 * min(headings / 4, 1.0)
    s += 0.25 * (1.0 - abs(min(prose_share, 1.0) - 0.8) / 0.8)
    s += 0.20 * (1.0 if 10 <= mean_sent <= 30 else 0.5)
    return round(max(0.0, min(s, 1.0)), 2)


# ---------------------------------------------------------------- protect

EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")
IPV4 = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
PHONE = re.compile(r"(?<!\w)\+\d{1,3}[ -]?\(?\d{2,4}\)?[ -]?\d{3,4}[ -]?\d{3,4}(?!\w)")
SECRETS = [
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36}\b"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?-----END [A-Z ]*PRIVATE KEY-----", re.S),
]
# Dotted numbers near version talk are versions, not hosts.
VERSION_CONTEXT = re.compile(
    r"\b(version|release|runtime|jdk\w*|java|v\d+\.\d+|\d+\.\d+\.\d{3,})\b", re.I
)
DOC_NETS = [ipaddress.ip_network(n) for n in ("192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24")]


def mask(text: str) -> tuple[str, int]:
    n = 0

    def ip(m):
        nonlocal n
        try:
            a = ipaddress.ip_address(m.group(0))
        except ValueError:
            return m.group(0)
        if VERSION_CONTEXT.search(text[max(0, m.start() - 80) : m.end() + 80]):
            return m.group(0)  # software versions such as 11.0.20.0, not hosts
        if a.is_private or a.is_loopback or a.is_link_local or a.is_unspecified or any(a in d for d in DOC_NETS):
            return m.group(0)
        n += 1
        return "<IP_ADDRESS>"

    def sub(rx, token, t):
        nonlocal n
        t, k = rx.subn(token, t)
        n += k
        return t

    text = sub(EMAIL, "<EMAIL>", text)
    text = IPV4.sub(ip, text)
    text = sub(PHONE, "<PHONE>", text)
    for rx in SECRETS:
        text = sub(rx, "<SECRET>", text)
    return text, n


# ---------------------------------------------------------------- enrich

FEATURE = re.compile(
    r"feature-state-notice[^>]*?>(?:(?!feature-state-notice).)*?feature-state-stage>(\w+)</span>"
    r"\s*since Kubernetes (v[\d.]+)(?:;\s*(enabled|disabled) by default)?",
    re.S,
)
GATE = re.compile(r'feature-state-notice[^>]*title="Feature Gate: (\w+)"')
GLOSSARY = re.compile(r"class=\"?glossary-tooltip\"?[^>]*aria-label=(?:'([^']+)'|\"([^\"]+)\")")
API_REF = re.compile(r"<a href=\"?/docs/reference/kubernetes-api/[^>\s\"]+\"?>([^<]+)</a>")
KIND = re.compile(r"^apiVersion:\s*(\S+)\s*\nkind:\s*(\w+)", re.M)


def enrich(html: str, text: str, langs: list[str]) -> dict:
    """Signals a docs-model buyer filters on, all read from the page itself."""
    features = []
    for m in re.finditer(r"feature-state-notice", html):
        seg = html[m.start() : m.start() + 1200]
        f = FEATURE.match(seg)
        if not f:
            continue
        g = GATE.match(seg)
        features.append(
            {
                "gate": g.group(1) if g else None,
                "stage": f.group(1).lower(),
                "since": f.group(2),
                **({"default": "on" if f.group(3) == "enabled" else "off"} if f.group(3) else {}),
            }
        )
    version = re.search(r"dropdown-item href=\"?https://kubernetes\.io/?\"?>(v[\d.]+)<", html)
    modified = re.search(r'article:modified_time" content="([^"]+)"', html)
    commit = re.search(r"kubernetes/website/commit/([0-9a-f]{40})", html)
    declared = KIND.findall(text)
    api = sorted({k for _, k in declared} | {a.strip() for a in API_REF.findall(html)})
    api_versions = sorted({g for g, _ in declared})
    glossary = sorted({a or b for a, b in GLOSSARY.findall(html)})
    counts: dict[str, int] = {}
    for lang in langs:
        counts[lang] = counts.get(lang, 0) + 1
    return {
        "docs_version": version.group(1) if version else None,
        "content_type": "concept",
        "last_modified": modified.group(1)[:10] if modified else None,
        "upstream_commit": f"kubernetes/website@{commit.group(1)[:10]}" if commit else None,
        "outline": re.findall(r"^## (.+)$", text, flags=re.M),
        "feature_states": features,
        "api_objects": api,
        "api_versions": api_versions,
        "glossary_terms": glossary,
        "code_blocks": counts,
    }


def split_for(cluster: str) -> str:
    """About 1 in 10 clusters held out; a cluster never straddles splits."""
    return "held_out" if hashlib.sha256(cluster.encode()).digest()[0] < 26 else "train"


# ---------------------------------------------------------------- main


def ai_opt_out(robots: urllib.robotparser.RobotFileParser, url: str, html: str, headers: dict) -> str:
    found = []
    for agent in AI_AGENTS:
        if not robots.can_fetch(agent, url):
            found.append(f"robots.txt disallows {agent}")
    meta = re.findall(r'<meta[^>]+name="(?:robots|tdm-reservation)"[^>]*>', html, flags=re.I)
    if any(re.search(r"noai|noimageai|content=\"1\"", m, flags=re.I) for m in meta):
        found.append("meta opt-out")
    if re.search(r"noai", headers.get("x-robots-tag", ""), flags=re.I) or headers.get("tdm-reservation") == "1":
        found.append("header opt-out")
    return "; ".join(found) or "none found"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=40)
    args = ap.parse_args()

    today = dt.date.today()
    week = f"{today.isocalendar().year}-W{today.isocalendar().week:02d}"
    robots = urllib.robotparser.RobotFileParser(SITE + "/robots.txt")
    robots.read()

    urls = concept_urls(args.limit)
    funnel = {"discovered": len(urls)}
    fetched, skipped = [], []
    for url in urls:
        if not robots.can_fetch(UA, url):
            skipped.append({"url": url, "reason": "robots.txt"})
            continue
        html, headers = fetch(url)
        opt = ai_opt_out(robots, url, html, headers)
        if opt != "none found":
            skipped.append({"url": url, "reason": opt})
            continue
        p = DocsyText()
        p.feed(html)
        text = p.text()
        fetched.append(
            {"url": url, "title": p.title.strip(), "text": text, "opt": opt, "extra": enrich(html, text, p.code_langs)}
        )
        time.sleep(DELAY_S)
    funnel["robots_and_opt_out_ok"] = len(fetched)

    kept = []
    for d in fetched:
        ok, why, stats = heuristics(d["text"])
        if ok:
            kept.append({**d, "stats": stats})
        else:
            skipped.append({"url": d["url"], "reason": f"filter: {why}"})
    funnel["after_filters"] = len(kept)

    seen, unique = set(), []
    for d in kept:
        h = hashlib.sha256(re.sub(r"\s+", " ", d["text"]).strip().encode()).hexdigest()
        if h in seen:
            skipped.append({"url": d["url"], "reason": "exact duplicate"})
            continue
        seen.add(h)
        unique.append({**d, "sha256": h})
    funnel["after_exact_dedup"] = len(unique)

    clusters = lsh_clusters([minhash(d["text"]) for d in unique])
    first: dict[int, int] = {}
    final = []
    for i, d in enumerate(unique):
        c = clusters[i]
        if c in first:
            skipped.append({"url": d["url"], "reason": f"near duplicate of {unique[first[c]]['url']}"})
            continue
        first[c] = i
        final.append({**d, "cluster": f"c_{c:04d}"})
    funnel["after_minhash_dedup"] = len(final)

    records, words_in, words_out, masked_total = [], 0, 0, 0
    for d in final:
        text, n_masked = mask(d["text"])
        masked_total += n_masked
        words_in += d["stats"]["word_count"]
        words_out += len(text.split())
        topic = d["url"][len(SITE + SECTION) :].strip("/").split("/")[0]
        records.append(
            {
                "id": "doc_" + d["sha256"][:12],
                "title": d["title"],
                "text": text,
                "origin": "crawl",
                "source_url": d["url"],
                "license": LICENSE,
                "attribution": ATTRIBUTION,
                "robots_txt": "allowed",
                "ai_opt_out": d["opt"],
                "collected_week": week,
                "lang": "en",
                "domain": f"software-docs/kubernetes/{topic}",
                **d["extra"],
                "word_count": len(text.split()),
                "quality_score": quality(text, d["stats"]),
                "quality_method": "heuristic-v1",
                "quality_signals": {k: v for k, v in d["stats"].items() if k != "word_count"},
                "minhash_cluster": d["cluster"],
                "split": split_for(d["cluster"]),
                "pii_spans_masked": n_masked,
                "sha256": d["sha256"],
                "pipeline_version": PIPELINE_VERSION,
            }
        )
    funnel["delivered"] = len(records)

    OUT.mkdir(parents=True, exist_ok=True)
    data = "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in records)
    (OUT / FILE).write_text(data, encoding="utf-8")
    file_sha = hashlib.sha256(data.encode()).hexdigest()

    report = {
        "pipeline_version": PIPELINE_VERSION,
        "collected_week": week,
        "source": SITE + SECTION,
        "funnel_documents": funnel,
        "words_delivered": words_out,
        "pii_spans_masked": masked_total,
        "removed": skipped,
        "file": {"name": FILE, "bytes": len(data.encode()), "sha256": file_sha, "records": len(records)},
    }
    (OUT / "funnel-report.jsonl").write_text(json.dumps(report, ensure_ascii=False) + "\n", encoding="utf-8")
    (OUT / "croissant.jsonld").write_text(croissant(file_sha, len(records)), encoding="utf-8")
    (OUT / "DATACARD.md").write_text(datacard(report, records), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "removed"}, indent=2))
    for s in skipped:
        print("removed:", s["reason"], s["url"])


def datacard(report: dict, records: list[dict]) -> str:
    f = report["funnel_documents"]
    scores = sorted(r["quality_score"] for r in records)
    median = scores[len(scores) // 2]
    removed = "\n".join(f"| {s['url']} | {s['reason']} |" for s in report["removed"]) or "| none | |"
    topics = sorted({r["domain"].rsplit("/", 1)[-1] for r in records})
    return f"""# Data card: kubernetes-concepts-sample

A public sample of the Pager Pete training-data pipeline: {len(records)} pages of the
Kubernetes concept documentation, crawled, cleaned, deduplicated, masked and
delivered as one JSONL file with provenance on every row.

| | |
|---|---|
| Records | {len(records)} documents, {report['words_delivered']:,} words |
| File | `{report['file']['name']}` ({report['file']['bytes']:,} bytes) |
| SHA-256 | `{report['file']['sha256']}` |
| Language | English |
| Domain | Software documentation: {", ".join(topics)} |
| Collected | {report['collected_week']} |
| Pipeline | {report['pipeline_version']} |
| Licence | CC BY 4.0, inherited from the source |
| Metadata | `croissant.jsonld` (MLCommons Croissant 1.0) |

## Attribution

{ATTRIBUTION}. Source: {report['source']}. The text is the Kubernetes Authors'
work, collected under its licence; changes are limited to extraction, whitespace
normalisation and the masking listed below. Re-use must keep this attribution.

## Collection

- Discovery: the site's `sitemap.xml`, filtered to `{SECTION}`, first {f['discovered']} URLs in order.
- Per URL: `robots.txt` checked for our crawler and for {", ".join(AI_AGENTS)};
  page `robots` and `tdm-reservation` meta tags and `X-Robots-Tag` / `tdm-reservation`
  headers checked for AI or text-and-data-mining opt-outs. Result recorded per row.
- One request every {DELAY_S:g} seconds, a plainly named crawler user agent, public pages only.

## Pipeline

| Stage | What runs |
|---|---|
| Extract | Main-content container only (no nav, sidebars, feedback widgets); headings, lists and code blocks kept as Markdown |
| Filter | English stop-word share >= {MIN_EN_STOPWORD_FRAC}; {MIN_WORDS} to {MAX_WORDS:,} words; mean word length {MEAN_WORD_LEN[0]} to {MEAN_WORD_LEN[1]}; symbol ratio <= {MAX_SYMBOL_RATIO}; duplicate-line share <= {MAX_DUP_LINE_FRAC}; alphabetic-word share >= {MIN_ALPHA_WORD_FRAC} (Gopher-style rules, loosened for code-heavy docs) |
| Deduplicate | Exact: SHA-256 of normalised text. Near: MinHash over 5-word shingles, 112 permutations, LSH with 14 bands of 8 rows (about 0.75 Jaccard) |
| Enrich | Docs version, feature-gate stages, upstream commit, code languages, API objects, glossary terms and outline, read from the page itself |
| Score | `quality_score` 0 to 1 from length, heading structure, prose share and sentence length (`quality_method: heuristic-v1`) |
| Protect | Emails, public IPv4 addresses, phone numbers and common secret formats (AWS keys, GitHub tokens, private keys) replaced with `<EMAIL>`, `<IP_ADDRESS>`, `<PHONE>`, `<SECRET>`. Private, loopback and documentation ranges and software version numbers are left as they are |
| Deliver | JSONL, this card, Croissant metadata, funnel report with file checksum |

## Funnel

| Stage | Documents |
|---|---|
| Discovered | {f['discovered']} |
| robots.txt and opt-out checks passed | {f['robots_and_opt_out_ok']} |
| After quality filters | {f['after_filters']} |
| After exact dedup | {f['after_exact_dedup']} |
| After MinHash dedup | {f['after_minhash_dedup']} |
| Delivered | {f['delivered']} |

Quality score: min {scores[0]}, median {median}, max {scores[-1]}.
Spans masked: {report['pii_spans_masked']}.

### Removed

| URL | Reason |
|---|---|
{removed}

## Fields

| Field | Meaning |
|---|---|
| `id` | `doc_` plus the first 12 hex characters of `sha256` |
| `title`, `text` | Page title; extracted text with Markdown headings, lists and fenced code |
| `origin` | `crawl` here; partner rows say `partner` and carry partner, licence and batch |
| `source_url`, `license`, `attribution` | Where the row came from and the terms it was taken under |
| `robots_txt`, `ai_opt_out` | Result of the checks above at collection time |
| `collected_week`, `lang`, `domain` | ISO week, language, topic path |
| `docs_version`, `content_type`, `last_modified`, `upstream_commit` | Kubernetes release the docs describe, page type, when the page last changed and the kubernetes/website commit that changed it |
| `outline` | The page's second-level headings, in order, for heading-aware chunking |
| `feature_states` | Every feature-state notice on the page: feature gate, stage (alpha, beta, stable, deprecated), the release it reached that stage and whether it is on by default |
| `api_objects`, `api_versions`, `glossary_terms` | API kinds the page links to or declares in YAML, the `apiVersion`s its YAML uses, and the glossary terms it defines in place |
| `code_blocks` | Code blocks by language; fences in `text` carry the same language tag |
| `quality_signals` | The raw filter measurements behind the pass, so you can re-threshold without re-crawling |
| `split` | `train` or `held_out`, assigned per near-duplicate cluster so no near-copy straddles the two |
| `word_count`, `quality_score`, `quality_method` | Size and score, and how the score was made |
| `minhash_cluster`, `pii_spans_masked`, `sha256` | Dedup cluster, masked span count, hash of the cleaned text |
| `pipeline_version` | Pipeline release that produced the row |

## Limits of this sample

This is a demonstration, deliberately small and from one well-kept source. It
differs from a client release in ways a buyer should know:

- The quality score is a transparent heuristic. Client releases use a trained
  classifier (fastText or embedding-based) calibrated on examples you approve.
- Language is checked with a stop-word rule because every page is English.
  Client releases use fastText language ID.
- No toxicity filter or benchmark decontamination was run: product documentation
  has little toxic content, and decontamination needs the benchmarks you name.
- No paragraph-level dedup: one site has little repeated boilerplate after extraction.
- Code blocks and example values (such as sample passwords in the Secrets page)
  are left as published, because they are documentation, not anyone's data.

Built by `ops/training-sample/build_sample.py` in the pagerpete.com repository.
Questions or a sample on your own sources: https://pagerpete.com/training-data/
"""


def croissant(sha: str, n: int) -> str:
    fields = [
        ("id", "sc:Text", "Stable record ID, doc_ + first 12 hex of sha256."),
        ("title", "sc:Text", "Page title."),
        ("text", "sc:Text", "Extracted, cleaned text: Markdown headings, lists and fenced code."),
        ("source_url", "sc:URL", "Page the text was collected from."),
        ("license", "sc:Text", "SPDX licence identifier of the source."),
        ("quality_score", "sc:Float", "Heuristic quality score, 0 to 1."),
        ("docs_version", "sc:Text", "Kubernetes release the page documents."),
        ("last_modified", "sc:Date", "Date the source page last changed."),
        ("upstream_commit", "sc:Text", "kubernetes/website commit that last changed the page."),
        ("minhash_cluster", "sc:Text", "Near-duplicate cluster after MinHash LSH."),
        ("split", "sc:Text", "train or held_out, assigned per near-duplicate cluster."),
        ("pii_spans_masked", "sc:Integer", "Spans replaced by <EMAIL>, <IP_ADDRESS>, <PHONE> or <SECRET>."),
    ]
    doc = {
        "@context": {
            "@language": "en",
            "@vocab": "https://schema.org/",
            "sc": "https://schema.org/",
            "cr": "http://mlcommons.org/croissant/",
            "rai": "http://mlcommons.org/croissant/RAI/",
            "dct": "http://purl.org/dc/terms/",
            "citeAs": "cr:citeAs",
            "column": "cr:column",
            "conformsTo": "dct:conformsTo",
            "data": {"@id": "cr:data", "@type": "@json"},
            "dataType": {"@id": "cr:dataType", "@type": "@vocab"},
            "extract": "cr:extract",
            "field": "cr:field",
            "fileObject": "cr:fileObject",
            "format": "cr:format",
            "jsonPath": "cr:jsonPath",
            "recordSet": "cr:recordSet",
            "source": "cr:source",
        },
        "@type": "sc:Dataset",
        "conformsTo": "http://mlcommons.org/croissant/1.0",
        "name": "kubernetes-concepts-sample",
        "description": (
            f"{n} Kubernetes concept pages, crawled with robots.txt and AI opt-out checks, "
            "extracted, filtered, deduplicated and PII-masked. A public sample of the "
            "Pager Pete training-data pipeline."
        ),
        "license": "https://creativecommons.org/licenses/by/4.0/",
        "url": "https://pagerpete.com/training-data/",
        "citeAs": ATTRIBUTION,
        "version": PIPELINE_VERSION,
        "distribution": [
            {
                "@type": "cr:FileObject",
                "@id": FILE,
                "name": FILE,
                "contentUrl": f"https://pagerpete.com/training-data/sample/{FILE}",
                "encodingFormat": "application/jsonlines",
                "sha256": sha,
            }
        ],
        "recordSet": [
            {
                "@type": "cr:RecordSet",
                "@id": "documents",
                "name": "documents",
                "field": [
                    {
                        "@type": "cr:Field",
                        "@id": f"documents/{name}",
                        "name": name,
                        "description": desc,
                        "dataType": dtype,
                        "source": {"fileObject": {"@id": FILE}, "extract": {"column": name}},
                    }
                    for name, dtype, desc in fields
                ],
            }
        ],
    }
    return json.dumps(doc, indent=2, ensure_ascii=False) + "\n"


if __name__ == "__main__":
    main()
