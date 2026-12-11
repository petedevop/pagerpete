# Data card: security-sample

Technical-documentation corpus for coding-agent training, built by the pipeline in this repository from run `sec-20261211b`.
Schema version `1.4`. Generated 2026-12-11.

## Summary

- **57 documents, 64,029 words, 148,766 tokens** (tokenizer: tiktoken o200k_base).
- Language: English only (identified by fastText lid.176 on prose). Format: JSONL, gzip, 1 shard(s); Parquet, zstd, 1 shard(s).
- Quality score range 0.68-0.91, median 0.80 (`heuristic-v1`, a ranking aid and not calibrated).
- Learned edu score (0-5): median 1.32, min 0.58, max 1.75.
- Doc types: advisory (57). Code languages: shell (20), python (15), go (8), typescript (7), javascript (6), json (3), http (3), xml (3), dockerfile (3), php (2).

## Distribution

Distribution: public-sample.

## Release selection (configs/release.toml + configs/clients/security-sample.toml [release])

min_quality 0.6, min_words 120, excluded doc types ['index'],
excluded sources [], allowed licenses all.

## Sources and licenses

| source | license | docs | words | mean quality |
|---|---|---:|---:|---:|
| github-advisories | CC-BY-4.0 | 57 | 64,029 | 0.80 |

Each record carries its `license` and `url`. Obligations by license (summary, not legal advice):

| license | obligation |
|---|---|
| CC-BY-4.0 | attribution required |

## Pipeline funnel

| stage | docs | words | tokens |
|---|---:|---:|---:|
| crawled pages | 60 | - | - |
| extracted | 60 | 69,310 | 171,444 |
| filtered | 57 | 64,507 | 150,438 |
| deduped | 57 | 64,029 | 148,825 |
| scored | 57 | 64,029 | 148,825 |
| protected | 57 | 64,029 | 148,766 |
| release | 57 | 64,029 | 148,766 |

Docs removed at each stage, by reason:

| stage: reason | docs |
|---|---:|
| filtered: gopher:mean_word_length | 3 |

## Safety and privacy

- PII/secret masking (emails, public IPs, phones, secrets): {'ip': 10, 'email': 6} placeholders inserted. Regex-based; **personal names and street addresses are not detected**.
- Benchmark decontamination (13-gram overlap): performed against humaneval, mbpp, swebench; a doc is dropped at >= 1 shared informative 13-gram(s) (SWE-bench: >= 5, because its patches and issues quote the repos' own docs). 0 docs in this release with weaker overlaps are kept and flagged in the `decontam_weak_json` column.
- Toxicity scoring: performed with `unitary/toxic-bert@4d6c22e74ba2` on every released doc (per-doc max over prose chunks; release drops docs above 0.5). The Hugging Face copy of this model scores slightly differently from the original Detoxify library, and technical vocabulary can cause false positives.

## Automated checks

No human sampling or approval step gates this release. What actually runs:

- **Repository gate:** `make check` (ruff lint + format check, then pytest on offline fixtures; same as GitHub Actions CI on `main`).
- **Release artifacts:** docs sorted by `id` before sharding; each release file listed in `manifest.json` with a SHA-256 checksum.
- **Per-stage accounting:** the funnel and drop-reason tables above are computed from stage outputs (every removed doc has a logged reason).
- **Safety steps:** PII masking, benchmark decontamination, and toxicity scoring are applied as described in this card (each marked performed or NOT PERFORMED).

## Known limitations

- Quality uses a heuristic score and a learned FineWeb-Edu score (`HuggingFaceFW/fineweb-edu-classifier@284663cbb2da`, trained on general web text: a second opinion on ranking, not ground truth for code docs).
- Page-capped crawl of 1 documentation site(s); coverage of large sites is partial.
- Boilerplate stripping is line-frequency based and can miss site chrome that varies per page.
- Token counts use tiktoken o200k_base; other tokenizers will differ.


## Files

| file | rows | size | sha256 (prefix) |
|---|---:|---:|---|
| train-00000-of-00001.jsonl.gz | 57 | 0.2 MB | `f72cdcdebca2` |
| train-00000-of-00001.parquet | 57 | 0.2 MB | `cf643469e857` |

Full checksums are in `manifest.json`.

## Reproduce

```bash
uv run --no-sync python -m training_data.run --client configs/clients/security-sample.toml --run-id sec-20261211b
```
