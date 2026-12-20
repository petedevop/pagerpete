.PHONY: install check fetch-sample

PY ?= .venv/bin/python

install:
	@test -d .venv || uv venv .venv
	uv pip install -e ".[dev]"

check:
	.venv/bin/ruff check leads tests
	.venv/bin/pytest -q

fetch-sample:
	$(PY) -m leads fetch sec_ia_firm_feed --dry-run --limit 5