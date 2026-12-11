#!/usr/bin/env python3
"""
Reproducible subset + woff2 build for Site Display/Sans/Mono fonts.
Run from repo root: python3 scripts/build-fonts.py
Requires: fonttools, brotli (install in a local venv).
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "public" / "fonts"
LICENSES = FONTS / "licenses"
CACHE = ROOT / ".cache" / "font-sources"

FAMILIES = (
    {
        "css_name": "Site Display",
        "file_stem": "site-display-400",
        "version": "v1",
        "license_file": "OFL-InstrumentSerif.txt",
        "sources": (
            "https://github.com/google/fonts/raw/main/ofl/instrumentserif/InstrumentSerif-Regular.ttf",
        ),
    },
    {
        "css_name": "Site Sans",
        "file_stem": "site-sans-400",
        "version": "v1",
        "license_file": "OFL-Geist.txt",
        "sources": (
            "https://github.com/vercel/geist-font/raw/main/fonts/Geist/ttf/Geist-Regular.ttf",
        ),
    },
    {
        "css_name": "Site Mono",
        "file_stem": "site-mono-400",
        "version": "v1",
        "license_file": "OFL-GeistMono.txt",
        "sources": (
            "https://github.com/vercel/geist-font/raw/main/fonts/GeistMono/ttf/GeistMono-Regular.ttf",
        ),
    },
)

# Printable ASCII + punctuation used on site (subset for glyphs the site renders).
EXTRA_CODEPOINTS = (
    0xB7,
    0x2013,
    0x2014,
    0x2026,
    0x2019,
    0x201C,
    0x201D,
    0xD7,
    0x25B2,
    0xA0,  # nbsp in a few strings
)


def required_codepoints(include_triangle: bool = True) -> list[int]:
    cps = list(range(0x20, 0x7F)) + list(EXTRA_CODEPOINTS)
    if not include_triangle:
        cps = [c for c in cps if c != 0x25B2]
    return sorted(set(cps))


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and dest.stat().st_size > 0:
        return
    print(f"fetch {url}")
    urllib.request.urlretrieve(url, dest)


def check_reserved_font_names(license_text: str, family_label: str) -> None:
    m = re.search(
        r"Reserved Font Name(?:\(s\))?\s*(?:\(s\))?\s*[:\s]+([^\n]+)",
        license_text,
        re.I,
    )
    if not m:
        return
    reserved = m.group(1).strip().rstrip(".")
    print(f"{family_label}: licence lists Reserved Font Name(s): {reserved}")
    print("  Subsetting is modification; CSS uses Site Display/Sans/Mono — confirm OFL compliance.")


def subset_to_woff2(ttf: Path, out: Path, css_name: str, required: list[int]) -> list[int]:
    from fontTools import subset
    from fontTools.ttLib import TTFont

    unicodes = ["U+{:04X}".format(c) for c in required]
    args = [
        str(ttf),
        f"--output-file={out}",
        "--flavor=woff2",
        "--layout-features=*",
        "--glyph-names",
        "--symbol-cmap",
        "--legacy-cmap",
        "--notdef-outline",
        "--no-hinting",
        "--desubroutinize",
        "--name-IDs=*",
        f"--name-languages=*",
    ]
    for u in unicodes:
        args.append(f"--unicodes={u}")

    subset.main(args)

    font = TTFont(out)
    cmap = font.getBestCmap() or {}
    covered = sorted(c for c in required_codepoints() if c in cmap)
    missing = sorted(set(required) - set(covered))
    if missing:
        raise SystemExit(f"{out.name}: missing codepoints {[hex(c) for c in missing]}")
    name_table = font["name"]
    for rec in name_table.names:
        if rec.nameID in (1, 4, 6):
            rec.string = css_name.encode(rec.getEncoding() or "utf-16-be")
    font.save(out)
    return covered


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_license(url: str, dest: Path) -> str:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not dest.is_file():
        print(f"fetch licence {url}")
        urllib.request.urlretrieve(url, dest)
    return dest.read_text(encoding="utf-8", errors="replace")


def main() -> int:
    try:
        import fontTools  # noqa: F401
    except ImportError:
        print("Install fonttools and brotli in a venv, then re-run.", file=sys.stderr)
        return 1

    LICENSES.mkdir(parents=True, exist_ok=True)
    FONTS.mkdir(parents=True, exist_ok=True)

    licence_urls = {
        "OFL-InstrumentSerif.txt": "https://raw.githubusercontent.com/google/fonts/main/ofl/instrumentserif/OFL.txt",
        "OFL-Geist.txt": "https://raw.githubusercontent.com/vercel/geist-font/main/OFL.txt",
        "OFL-GeistMono.txt": "https://raw.githubusercontent.com/vercel/geist-font/main/OFL.txt",
    }
    for fname, url in licence_urls.items():
        text = fetch_license(url, LICENSES / fname)
        check_reserved_font_names(text, fname)

    total_bytes = 0
    for spec in FAMILIES:
        ttf_name = spec["sources"][0].rstrip("/").split("/")[-1]
        cached = CACHE / ttf_name
        download(spec["sources"][0], cached)
        from fontTools.ttLib import TTFont

        src_cmap = (TTFont(cached).getBestCmap() or {})
        req = required_codepoints(include_triangle=0x25B2 in src_cmap)
        out_name = f"{spec['file_stem']}.{spec['version']}.woff2"
        out_path = FONTS / out_name
        covered = subset_to_woff2(cached, out_path, spec["css_name"], req)
        size = out_path.stat().st_size
        total_bytes += size
        if size > 20 * 1024:
            raise SystemExit(f"{out_name}: {size} B exceeds 20 KB per-font cap")
        manifest = {
            "file": out_name,
            "family": spec["css_name"],
            "weight": 400,
            "sha256": sha256_file(out_path),
            "codepoints": covered,
            "required": req,
			"license": f"fonts/licenses/{spec['license_file']}",
        }
        manifest_path = FONTS / f"{spec['file_stem']}.{spec['version']}.codepoints.json"
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        print(f"ok: {out_name} {size} B")

    if total_bytes > 48 * 1024:
        raise SystemExit(f"total font bytes {total_bytes} > 48 KB cap")

    print(f"total woff2: {total_bytes} B (≤ {48 * 1024})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
