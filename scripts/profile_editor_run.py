"""Summarize area, capture and repeated operation timings from a Windows run."""
import argparse
import json
import math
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
        if area == "main-menu-gesture-settlement":
            gesture_timings(evidence.get("checks", []))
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


def gesture_timings(checks):
    for check in checks:
        frames = check.get("frames", [])
        published = next((frame["ms"] for frame in frames if frame.get("revision") == check.get("revision")), None)
        if published is None or len(frames) < 2:
            continue
        gaps = sorted(after["ms"] - before["ms"] for before, after in zip(frames, frames[1:]))
        p95, p99 = (gaps[math.ceil(len(gaps) * p) - 1] for p in (.95, .99))
        late = sum(gap > 16.7 for gap in gaps)
        print(f"  {check['name']}: release to first saved frame {published:.1f} ms")
        print(f"    sampled gaps n={len(gaps)}, median {median(gaps):.1f} ms, p95 {p95:.1f} ms, "
              f"p99 {p99:.1f} ms, {late} over 16.7 ms")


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
