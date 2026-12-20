"""Infer colo operator when Epoch leaves Owner blank."""
from __future__ import annotations

_PREFIX_OPERATORS: tuple[tuple[str, str], ...] = (
    ("Vantage ", "Vantage Data Centers"),
    ("STACK ", "STACK Infrastructure"),
    ("QTS ", "QTS Realty Trust"),
)


def infer_operator(site: dict) -> None:
    if site.get("operator"):
        return
    name = str(site.get("name") or "")
    for prefix, operator in _PREFIX_OPERATORS:
        if name.startswith(prefix):
            site["operator"] = operator
            return