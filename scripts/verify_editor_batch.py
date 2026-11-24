"""Plan or resume a grouped stopped-editor regression on the current checkout."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import studio


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("areas", nargs="+", choices=sorted(studio.EDITOR_AREAS))
    parser.add_argument("--plan", action="store_true")
    parser.add_argument("--exact", action="store_true", help="Schedule every area without a formal candidate match")
    args = parser.parse_args()
    if args.plan:
        return studio.verify_editor(*args.areas, resume=True, plan=True, exact=args.exact)
    with studio.desktop_owner():
        return studio.verify_editor(*args.areas, resume=True, exact=args.exact)


if __name__ == "__main__":
    sys.exit(main())
