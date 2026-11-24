"""Plan or resume a batch of registered stopped-editor checks."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import studio


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--areas", nargs="+", required=True, metavar="AREA",
                        help="One or more registered test areas")
    parser.add_argument("--plan", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--feedback", dest="acceptance", action="store_false",
                      help="Run focused implementation checks and keep feedback separate (default)")
    mode.add_argument("--acceptance", dest="acceptance", action="store_true",
                      help="Run candidate-bound acceptance checks and write formal receipts")
    parser.set_defaults(acceptance=False)
    args = parser.parse_args()
    args.areas = [studio.resolve_editor_area(name, studio.EDITOR_AREAS) for name in args.areas]
    unknown = sorted(set(args.areas) - studio.EDITOR_AREAS.keys())
    if unknown:
        parser.error("unregistered test area(s): " + ", ".join(unknown))
    if args.plan:
        return studio.verify_editor(*args.areas, resume=True, plan=True, acceptance=args.acceptance)
    with studio.desktop_owner():
        return studio.verify_editor(*args.areas, resume=True, acceptance=args.acceptance)


if __name__ == "__main__":
    sys.exit(main())
