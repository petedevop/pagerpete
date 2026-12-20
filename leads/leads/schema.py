from __future__ import annotations

import hashlib
import json
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from typing import Any


@dataclass(frozen=True)
class BuyerLead:
    """Normalised outbound lead for a potential data-feed client."""

    lead_id: str
    source: str
    company_name: str
    domain: str | None
    buyer_kind: str
    city: str | None
    state: str | None
    country: str
    signal: str
    source_url: str
    crd: str
    attributes: dict[str, Any] = field(default_factory=dict)
    fetched_at: str = ""

    def to_json(self) -> str:
        return json.dumps(asdict(self), ensure_ascii=False, separators=(",", ":"))

    @staticmethod
    def new_id(*, source: str, crd: str) -> str:
        raw = f"{source}:{crd}".encode()
        return hashlib.sha256(raw).hexdigest()[:24]

    @staticmethod
    def now_iso() -> str:
        return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")