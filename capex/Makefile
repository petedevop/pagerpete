.PHONY: install check fetch build validate

PY ?= .venv/bin/python

install:
	@test -d .venv || uv venv .venv
	uv pip install -e ".[dev]"

SEC_USER_AGENT ?= PagerPete pete@pagerpete.com

export SEC_USER_AGENT

fetch:
	$(PY) -m capex fetch

build:
	$(PY) -m capex build

validate:
	$(PY) -m capex validate site-data/capex-map.json

check:
	.venv/bin/ruff check capex tests
	.venv/bin/pytest -q
	$(PY) -m capex validate site-data/capex-map.json