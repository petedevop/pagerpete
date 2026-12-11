# /training-data/ — plan and industry primer

Page: `public/training-data/index.html` → https://pagerpete.com/training-data/
Status: v1 built Dec 2026. Home, recruiters and CV pages unchanged.

## 1. Positioning

You are not a labelling shop (Scale, Surge, Labelbox) and not a data marketplace. Your edge is
**data engineering + infrastructure**: sourcing, pipelines, quality gates and reliable delivery.
Sell that as "full-service training-data pipelines, run by an SRE". Human annotation (RLHF
raters, expert SFT writers) can be subcontracted later; do not promise it on day one.

## 2. What buyers actually buy (use these names)

| Product | What it is | Typical format |
|---|---|---|
| Pretraining corpora | Large, deduplicated, filtered text/code from a domain | Parquet / JSONL shards, tokenised stats |
| SFT data | Instruction → response pairs | JSONL (`messages` chat format) |
| Preference data | Prompt + chosen/rejected pairs for RLHF / DPO | JSONL |
| Eval sets | Held-out, decontaminated test sets with gold labels | JSONL + scoring script |
| RAG / grounding corpora | Fresh, chunked, de-duped documents with metadata | Parquet, or a Kafka feed |
| Multimodal | Image/audio/video + captions/transcripts | WebDataset (tar shards) |

## 3. The pipeline vocabulary (what the page says)

1. **Sourcing**: licensed data partnerships (data licensing agreements), first-party collection,
   compliant crawling, synthetic generation.
2. **Extraction**: HTML → clean text, boilerplate removal, language ID.
3. **Deduplication**: exact (hash) and near-duplicate (MinHash + LSH), at document and line level.
4. **Quality filtering**: heuristic rules (length, symbol ratio, repetition), perplexity filtering
   against a reference model, classifier-based quality scores (the FineWeb-Edu approach).
5. **Safety & privacy**: toxicity filtering, PII detection and redaction.
6. **Decontamination**: n-gram overlap checks against public benchmarks, so a customer's eval
   scores stay honest.
7. **Mixing & weighting**: domain mixture weights, up/down-sampling, temperature sampling.
8. **Provenance**: per-record source, licence, crawl timestamp and transform version (lineage);
   a datasheet / data card per release.
9. **Delivery**: versioned snapshots to the customer's S3 (cross-account), manifests with
   checksums, or a continuous Kafka stream with a schema registry.

## 4. Your question about "gradients and weighting"

"Gradients" is not a data-quality measure you would sell; it is a model-training term. Where it
does touch data: *influence functions / data attribution* use gradients to estimate which training
examples helped or hurt a model, and methods like *DoReMi* learn domain mixture weights. That is
research-grade work done by the customer's ML team. On the page, talk about what you control and
can measure:

- **Quality score** per record (classifier or perplexity), with thresholds agreed in the spec
- **Mixture weights** per domain/source, adjustable each week
- **Duplicate rate**, **PII residual rate**, **contamination rate** (should be ~0 vs named benchmarks)
- **Label accuracy vs a gold set**, and **inter-annotator agreement** (Cohen's kappa,
  Krippendorff's alpha) if any human labelling is involved
- **Coverage / diversity** (topic, language, source distribution) and **freshness**

## 5. Legal: the part that decides whether serious buyers talk to you

AI labs' legal teams now ask about provenance before anything else. "Bots that passively retrieve
data online" reads as risk to them. Say instead: **compliant collection** that honours robots.txt,
site terms, rate limits and machine-readable AI/TDM opt-outs, with licensing preferred. Know:

- EU DSM Directive Art. 4 (text-and-data-mining opt-out) and the **EU AI Act** Art. 53 (GPAI
  providers must publish a summary of training content and respect opt-outs)
- GDPR / CCPA for any personal data → PII redaction by default
- US copyright litigation over training data is ongoing; licensed or public-domain sources are the
  safe default. Get a lawyer to review a template data licensing agreement before the first deal.

## 6. Engagement model (on the page)

Discovery call → **data spec** (sources, schema, filters, volumes, metrics) → **pilot sample**
with a quality report → production delivery → **weekly requirements review** to adjust sources,
transforms, weights or schema. Delivery pipeline on AWS (EKS, MSK/Kafka, S3), target **99.9%
availability**, with a status/metrics view.

## 7. Next steps (not done)

- Link the page from the home page (footer or FAQ) once you're happy with the copy.
- Build a real pilot dataset (e.g. one open-licence domain corpus) and publish its data card:
  proof beats claims.
- Have a lawyer draft the data licensing / services agreement.
- Optional: a sample data card and quality report as a downloadable PDF.
