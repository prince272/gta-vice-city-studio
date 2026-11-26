"""Summarize area, capture and repeated operation timings from a Windows run."""
import argparse
import json
from collections import defaultdict
from statistics import median
from pathlib import Path


def summarize(directory):
    report = json.loads((directory / "report.json").read_text(encoding="utf-8"))
    # The verifier creates the directory immediately before starting its checks.
    started = directory.stat().st_birthtime
    for area, check in report["checks"].items():
        result = directory / area / Path(check["evidence"]).name
        if not result.exists():
            result = directory / Path(check["evidence"]).name
        if not result.is_file():
            print(f"{area}: missing observation file")
            started = None
            continue
        end = result.stat().st_mtime
        duration = f"{end - started:.1f}s" if started is not None and end >= started else "unknown"
        if "seconds" in check:
            duration = f"{check['seconds']:.1f}s"
        print(f"{area}  {duration}  {check['outcome']}")
        if "journeySeconds" in check and "evidenceSeconds" in check:
            print(f"  Journey {check['journeySeconds']:.1f}s, evidence checks {check['evidenceSeconds']:.1f}s")
        try:
            evidence = json.loads(result.read_bytes())
        except (OSError, ValueError):
            evidence = None
        if not isinstance(evidence, dict):
            print("  Observation unavailable for step timings")
            started = end
            continue
        if area in ("main-menu-frames", "main-menu-sizing"):
            checks = evidence.get("checks", [])
            revisions = sum("revision" in item for item in checks)
            print(f"  {len(checks)} observations, including {revisions} journal transactions")
        for name, timing in sorted(evidence.get("timings", {}).items(), key=lambda item: -item[1]["milliseconds"]):
            calls, elapsed = timing["calls"], timing["milliseconds"]
            print(f"  {name}: {elapsed / 1000:.1f}s across {calls} calls ({elapsed / calls:.0f} ms/call)")
        if area == "main-menu-frames" and started is not None:
            markers = [result.parent / "frames-stock.png"]
            for side in ("left", "top", "bottom", "right"):
                markers.extend([result.parent / f"texture-{side}.png", result.parent / f"reopen-{side}.png"])
            previous_time, previous_name = started, "start"
            for marker in [*markers, result]:
                if marker.is_file():
                    timestamp = marker.stat().st_mtime
                    if previous_time <= timestamp <= end:
                        print(f"  {previous_name} to {marker.stem}: {timestamp - previous_time:.1f}s")
                        previous_time, previous_name = timestamp, marker.stem
        started = end


def history(directory):
    """Rank completed native areas by measured or historically estimated time."""
    timings = defaultdict(list)
    failed = defaultdict(int)
    for path in directory.glob("*/report.json"):
        report = json.loads(path.read_bytes())
        started = path.parent.stat().st_birthtime
        for name, check in report.get("checks", {}).items():
            result = path.parent / name / (name + ".json")
            if not result.is_file():
                result = path.parent / (name + ".json")
            end = result.stat().st_mtime if result.is_file() else None
            duration = check.get("seconds")
            if duration is None and end is not None and started is not None and end >= started:
                duration = end - started
            if check.get("outcome") == "Failed":
                failed[name] += 1
            if duration is not None and check.get("outcome") == "Passed":
                timings[name].append(duration)
            started = end
    for name in sorted(timings.keys() | failed.keys(), key=lambda n: -sum(timings[n])):
        values = timings[name]
        typical = f"{median(values):.1f}s" if values else "unavailable"
        print(f"{name:38} {len(values):4} timed passes  {failed[name]:3} failures  median {typical}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Original completed run folder under out/test-runs/editor-only")
    parser.add_argument("--history", action="store_true", help="Rank areas across retained runs")
    args = parser.parse_args()
    (history if args.history else summarize)(args.directory)
