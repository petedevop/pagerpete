# Data card: kubernetes-concepts-sample

A public sample of the Pager Pete training-data pipeline: 37 pages of the
Kubernetes concept documentation, crawled, cleaned, deduplicated, masked and
delivered as one JSONL file with provenance on every row.

| | |
|---|---|
| Records | 37 documents, 56,175 words |
| File | `kubernetes-concepts-sample.jsonl` (432,866 bytes) |
| SHA-256 | `4f9fe51f6246c4f57ed01b68e4a85e82603f4b7cdcc5ea6e74b13415175d4cb7` |
| Language | English |
| Domain | Software documentation: architecture, cluster-administration, configuration, containers |
| Collected | 2026-W50 |
| Pipeline | sample-1.1 |
| Licence | CC BY 4.0, inherited from the source |
| Metadata | `croissant.jsonld` (MLCommons Croissant 1.0) |

## Attribution

Kubernetes Documentation, (c) The Kubernetes Authors, CC BY 4.0. Source: https://kubernetes.io/docs/concepts/. The text is the Kubernetes Authors'
work, collected under its licence; changes are limited to extraction, whitespace
normalisation and the masking listed below. Re-use must keep this attribution.

## Collection

- Discovery: the site's `sitemap.xml`, filtered to `/docs/concepts/`, first 40 URLs in order.
- Per URL: `robots.txt` checked for our crawler and for GPTBot, ClaudeBot, CCBot, Google-Extended, anthropic-ai;
  page `robots` and `tdm-reservation` meta tags and `X-Robots-Tag` / `tdm-reservation`
  headers checked for AI or text-and-data-mining opt-outs. Result recorded per row.
- One request every 2 seconds, a plainly named crawler user agent, public pages only.

## Pipeline

| Stage | What runs |
|---|---|
| Extract | Main-content container only (no nav, sidebars, feedback widgets); headings, lists and code blocks kept as Markdown |
| Filter | English stop-word share >= 0.08; 150 to 100,000 words; mean word length 3.0 to 10.0; symbol ratio <= 0.1; duplicate-line share <= 0.3; alphabetic-word share >= 0.7 (Gopher-style rules, loosened for code-heavy docs) |
| Deduplicate | Exact: SHA-256 of normalised text. Near: MinHash over 5-word shingles, 112 permutations, LSH with 14 bands of 8 rows (about 0.75 Jaccard) |
| Enrich | Docs version, feature-gate stages, upstream commit, code languages, API objects, glossary terms and outline, read from the page itself |
| Score | `quality_score` 0 to 1 from length, heading structure, prose share and sentence length (`quality_method: heuristic-v1`) |
| Protect | Emails, public IPv4 addresses, phone numbers and common secret formats (AWS keys, GitHub tokens, private keys) replaced with `<EMAIL>`, `<IP_ADDRESS>`, `<PHONE>`, `<SECRET>`. Private, loopback and documentation ranges and software version numbers are left as they are |
| Deliver | JSONL, this card, Croissant metadata, funnel report with file checksum |

## Funnel

| Stage | Documents |
|---|---|
| Discovered | 40 |
| robots.txt and opt-out checks passed | 40 |
| After quality filters | 37 |
| After exact dedup | 37 |
| After MinHash dedup | 37 |
| Delivered | 37 |

Quality score: min 0.49, median 0.9, max 0.99.
Spans masked: 2.

### Removed

| URL | Reason |
|---|---|
| https://kubernetes.io/docs/concepts/architecture/cloud-controller/ | filter: duplicate lines |
| https://kubernetes.io/docs/concepts/cluster-administration/certificates/ | filter: word count |
| https://kubernetes.io/docs/concepts/cluster-administration/logging/ | filter: duplicate lines |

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

Built with the [petedevop/training-data](https://github.com/petedevop/training-data) pipeline (`python -m training_data.sample`).
Questions or a sample on your own sources: https://pagerpete.com/ai/
