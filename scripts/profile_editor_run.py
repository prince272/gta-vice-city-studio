"""Estimate area and Frames checkpoint timings from an original Windows run."""
import argparse
import json
from pathlib import Path


def summarize(directory):
    report = json.loads((directory / "report.json").read_text(encoding="utf-8"))
    # The verifier creates the directory immediately before starting its checks.
    started = directory.stat().st_birthtime
    for area, check in report["checks"].items():
        result = directory / Path(check["evidence"]).name
        if not result.is_file():
            print(f"{area}: missing observation file")
            started = None
            continue
        end = result.stat().st_mtime
        duration = f"{end - started:.1f}s" if started is not None and end >= started else "unknown"
        print(f"{area}  {duration}  {check['outcome']}")
        if area == "main-menu-frames" and started is not None:
            markers = [directory / "frames-stock.png"]
            for side in ("left", "top", "bottom", "right"):
                markers.extend([directory / f"texture-{side}.png", directory / f"reopen-{side}.png"])
            previous_time, previous_name = started, "start"
            for marker in [*markers, result]:
                if marker.is_file():
                    timestamp = marker.stat().st_mtime
                    if previous_time <= timestamp <= end:
                        print(f"  {previous_name} to {marker.stem}: {timestamp - previous_time:.1f}s")
                        previous_time, previous_name = timestamp, marker.stem
        started = end


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Original completed run folder under out/test-runs/editor-only")
    args = parser.parse_args()
    summarize(args.directory)
