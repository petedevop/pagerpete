from __future__ import annotations

import time
from dataclasses import dataclass, field

import httpx

DEFAULT_UA = "PagerPete-LeadResearch/1.0 (contact: pete@pagerpete.com)"
_MIN_INTERVAL_S = 1.0


@dataclass
class PoliteClient:
    """Rate-limited HTTP GETs with a stable User-Agent (SEC fair access)."""

    user_agent: str = DEFAULT_UA
    min_interval_s: float = _MIN_INTERVAL_S
    timeout_s: float = 180.0
    _last_get: float = field(default=0.0, init=False)

    def get(self, url: str) -> httpx.Response:
        wait = self.min_interval_s - (time.monotonic() - self._last_get)
        if wait > 0:
            time.sleep(wait)
        headers = {"User-Agent": self.user_agent, "Accept-Encoding": "gzip, deflate"}
        with httpx.Client(timeout=self.timeout_s, follow_redirects=True, headers=headers) as client:
            resp = client.get(url)
        self._last_get = time.monotonic()
        return resp