"""robots.txt by the standard (RFC 9309): wildcards count, and the longest matching rule wins.

Python's own parser takes the first match instead, so it gets "Disallow: /*/, Allow: /taxes/" wrong.
"""

from __future__ import annotations

import re
from urllib.parse import unquote, urlparse


def _pattern(rule: str) -> re.Pattern[str]:
    end = "$" if rule.endswith("$") else ""
    body = ".*".join(re.escape(unquote(part)) for part in rule.removesuffix("$").split("*"))
    return re.compile(body + end)


class Robots:
    def __init__(self, text: str, agent: str) -> None:
        groups: dict[str, dict] = {}
        names: list[str] = []
        in_rules = False
        for line in text.splitlines():
            key, _, value = line.split("#")[0].partition(":")
            key, value = key.strip().lower(), value.strip()
            if key == "user-agent":
                if in_rules:
                    names, in_rules = [], False
                names.append(value.lower())
                groups.setdefault(value.lower(), {"rules": [], "delay": None})
            elif key in ("allow", "disallow", "crawl-delay"):
                in_rules = True
                for name in names:
                    if key == "crawl-delay":
                        if re.fullmatch(r"\d+(\.\d+)?", value):
                            groups[name]["delay"] = float(value)
                    elif value:
                        groups[name]["rules"].append((key == "allow", value))
        token = agent.split("/")[0].lower()
        group = groups.get(token) or groups.get("*") or {"rules": [], "delay": None}
        self.delay: float | None = group["delay"]
        self.rules = [(len(rule), allow, _pattern(rule)) for allow, rule in group["rules"]]

    def allows(self, url: str) -> bool:
        parsed = urlparse(url)
        path = unquote(parsed.path or "/") + (f"?{unquote(parsed.query)}" if parsed.query else "")
        hits = [(size, allow) for size, allow, pattern in self.rules if pattern.match(path)]
        # Longest rule wins, and Allow wins a tie.
        return max(hits)[1] if hits else True
