"""Plan or resume a batch of registered stopped-editor checks."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import studio
from editor_evidence import changed_editor_areas, working_tree_changes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    selection = parser.add_mutually_exclusive_group(required=True)
    selection.add_argument("--areas", nargs="+", metavar="AREA", help="One or more registered test areas")
    selection.add_argument("--screen", metavar="SCREEN_ID", help="Focused areas observing a source screen")
    selection.add_argument("--changed", action="store_true",
                           help="Print JSON recommending stopped-editor areas for Git changes, without running them")
    parser.add_argument("--paths", nargs="+", metavar="REPO_PATH",
                        help="With --changed, use these repository-relative files in place of the Git working tree")
    parser.add_argument("--plan", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--feedback", dest="acceptance", action="store_false",
                      help="Run focused implementation checks and keep feedback separate (default)")
    mode.add_argument("--acceptance", dest="acceptance", action="store_true",
                      help="Run candidate-bound acceptance checks and write formal receipts")
    parser.set_defaults(acceptance=None)
    args = parser.parse_args()
    if args.changed:
        if args.acceptance is not None or args.plan:
            parser.error("--changed is a read-only recommendation. Use --areas or --screen for receipt planning and execution.")
        try:
            paths = args.paths or working_tree_changes(studio.ROOT)
            report = changed_editor_areas(studio.EDITOR_AREAS, paths)
        except ValueError as error:
            parser.error(str(error))
        except (OSError, subprocess.CalledProcessError) as error:
            parser.exit(1, f"Cannot inspect editor inputs ({type(error).__name__}). Check Git and the repository files.\n")
        print(json.dumps(report, indent=2))
        return 0
    if args.paths:
        parser.error("--paths requires --changed")
    if args.screen:
        try:
            args.areas = studio.screen_batch_areas(args.screen)
        except (KeyError, ValueError) as error:
            parser.error(str(error))
    args.acceptance = bool(args.acceptance)
    args.areas = [studio.resolve_editor_area(name, studio.EDITOR_AREAS) for name in args.areas]
    unknown = sorted(set(args.areas) - studio.EDITOR_AREAS.keys())
    if unknown:
        parser.error("unregistered test area(s): " + ", ".join(unknown))
    scope = {"screen": args.screen} if args.screen else {}
    if args.plan:
        return studio.verify_editor(*args.areas, resume=True, plan=True, acceptance=args.acceptance, **scope)
    with studio.desktop_owner():
        return studio.verify_editor(*args.areas, resume=True, acceptance=args.acceptance, **scope)


if __name__ == "__main__":
    sys.exit(main())
