from __future__ import annotations

import argparse
import sys
from pathlib import Path

from capex.fetch import FETCHERS, run_fetch

ROOT = Path(__file__).resolve().parents[1]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m capex")
    sub = parser.add_subparsers(dest="cmd", required=True)

    fetch_p = sub.add_parser("fetch", help="Download and cache upstream sources")
    fetch_p.add_argument("--refresh", action="store_true", help="Ignore cache")
    fetch_p.add_argument(
        "--only",
        choices=list(FETCHERS),
        help="Fetch a single source",
    )

    sub.add_parser("build", help="Merge sources into capex-map.json")
    week_p = sub.add_parser("weekly", help="Cut a weekly report issue")
    week_p.add_argument("--id", help="UTC date of the cut (default today)")
    week_p.add_argument("--seed-from", help="Folder with capex-map.json and tables/ to start from")
    week_p.add_argument("--seed-id", help="Date that folder was published")

    val_p = sub.add_parser("validate", help="Validate capex-map.json")
    val_p.add_argument(
        "path",
        nargs="?",
        default=str(ROOT / "site-data" / "capex-map.json"),
    )

    args = parser.parse_args(argv)

    if args.cmd == "fetch":

        run_fetch(refresh=args.refresh, only=args.only)
        return 0
    if args.cmd == "build":
        from capex.build import run_build

        run_build()
        return 0
    if args.cmd == "weekly":
        from capex.weekly import run

        run(args.id, args.seed_from, args.seed_id)
        return 0
    if args.cmd == "validate":
        from capex.validate import validate_file

        validate_file(Path(args.path))
        print(f"OK: {args.path}")
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())