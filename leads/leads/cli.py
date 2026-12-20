from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CACHE = ROOT / "data" / "cache"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m leads",
        description="Fetch normalised buyer leads for Pager Pete's fund/quant ICP.",
    )
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("list-sources", help="Show configured lead sources")

    fetch_p = sub.add_parser("fetch", help="Fetch leads from one source")
    fetch_p.add_argument("source", help=f"Source id ({', '.join(['sec_ia_firm_feed'])})")
    fetch_p.add_argument("--limit", type=int, default=0, help="Stop after N leads (0 = all)")
    fetch_p.add_argument("--states", default="", help="Comma-separated US states (e.g. NY,CT,CA)")
    fetch_p.add_argument(
        "--no-exempt",
        action="store_true",
        help="Skip exempt reporting advisers (ERA private-fund exemption)",
    )
    fetch_p.add_argument("--dry-run", action="store_true", help="Print JSONL to stdout")
    fetch_p.add_argument(
        "--cache",
        type=Path,
        default=None,
        help="Optional path to reuse/store the raw gzip feed",
    )
    fetch_p.add_argument("--refresh", action="store_true", help="Ignore --cache and re-download")

    args = parser.parse_args(argv)

    if args.cmd == "list-sources":
        from leads.sources.registry import SOURCE_IDS, get_source

        for sid in SOURCE_IDS:
            meta = get_source(sid)[1]()
            print(f"{meta['id']}\t{meta['title']}")
        return 0

    if args.cmd == "fetch":
        from leads.sources.registry import get_source

        fetch_fn, _ = get_source(args.source)
        cache = args.cache
        if cache is None and not args.refresh:
            cache = DEFAULT_CACHE / f"{args.source}.xml.gz"
        if args.refresh and cache and cache.is_file():
            cache.unlink()
        leads = fetch_fn(
            limit=args.limit,
            states=args.states,
            include_exempt=not args.no_exempt,
            cache_path=cache,
        )
        if args.dry_run:
            for row in leads:
                sys.stdout.write(row.to_json() + "\n")
            sys.stderr.write(f"fetched {len(leads)} lead(s)\n")
            return 0
        out_dir = ROOT / "data" / "out"
        out_dir.mkdir(parents=True, exist_ok=True)
        stamp = leads[0].fetched_at[:10] if leads else "empty"
        out_path = out_dir / f"{args.source}-{stamp}.jsonl"
        out_path.write_text("".join(r.to_json() + "\n" for r in leads), encoding="utf-8")
        print(out_path)
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())