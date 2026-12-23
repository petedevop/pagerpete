from __future__ import annotations

from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
CURATED = ROOT / "curated"


def _load(name: str) -> dict | list:
    path = CURATED / name
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def load_tickers() -> dict:
    raw = _load("tickers.yaml") or {}
    return raw.get("entities", raw)


def load_sites() -> list[dict]:
    return _load("sites.yaml") or []


def load_flags() -> tuple[dict[str, list], list[dict]]:
    raw = _load("flags.yaml") or {}
    return raw.get("by_site", {}), raw.get("events", [])


def load_nuclear() -> list[dict]:
    return _load("nuclear.yaml") or []


def load_ticker_power() -> list[dict]:
    return _load("ticker_power.yaml") or []


def load_context() -> list[dict]:
    return _load("context.yaml") or []

def load_evidence_review() -> dict[str, dict]:
    return _load("evidence_review.yaml") or {}


def load_texas_sites() -> list[dict]:
    return _load("texas_sites.yaml") or []


def load_source_register() -> list[dict]:
    return _load("source_register.yaml") or []
