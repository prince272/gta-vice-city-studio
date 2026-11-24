"""Run an ordered subset of the existing stopped Windows editor checks."""

import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import studio


def matching_areas(candidate):
    path = studio.STATE / "editor-acceptance.json"
    report = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    return studio.accepted_editor_checks(
        report.get("focusedChecks", {}), candidate, studio.digest(studio.ROOT / "Prompt.md")
    )


def run_checks(names):
    command = [sys.executable, str(studio.ROOT / "tools/studio.py"), "verify", "--editor-only"]
    for name in names:
        command.extend(["--editor-area", name])
    return subprocess.run(command, cwd=studio.ROOT).returncode


def batch(areas, plan=False):
    if not studio.current():
        print("Build the current renderer with npm.cmd run build before verification.")
        return 1
    candidate = studio.verification_identity()
    accepted = matching_areas(candidate)
    pending = [name for name in dict.fromkeys(areas) if name not in accepted]
    print(f"Candidate {candidate}", flush=True)
    print("Matching passes:", ", ".join(name for name in dict.fromkeys(areas) if name in accepted) or "none")
    print("Run together:", ", ".join(pending) or "none", flush=True)
    if plan:
        return 0
    if pending:
        if studio.verification_identity() != candidate or not studio.current():
            print("Build or source changed. Run the batch again on the intended candidate.")
            return 1
        status = run_checks(pending)
        if status:
            return status
    accepted = matching_areas(candidate)
    if (studio.verification_identity() != candidate or not studio.current()
            or any(name not in accepted for name in areas)):
        print("The requested areas need matching passes on the current build.")
        return 1
    print("All requested editor areas have validated passes on this candidate.")
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("areas", nargs="+", choices=sorted(studio.EDITOR_AREAS),
                        help="All editor areas affected by the completed batch")
    parser.add_argument("--plan", action="store_true", help="Show matching passes and planned checks")
    args = parser.parse_args()
    if args.plan:
        return batch(args.areas, plan=True)

    # The editor exercises native focus on the Windows desktop. Serialize batch
    # launchers and check for an already-running direct verifier before dispatch.
    import msvcrt
    lock = studio.ROOT / "out/editor-batch.lock"
    lock.parent.mkdir(exist_ok=True)
    with lock.open("a+b") as stream:
        stream.seek(0)
        try:
            msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            print("Another editor batch is active. Use --plan to inspect the next batch.")
            return 1
        query = (
            "Get-CimInstance Win32_Process -Filter \"Name = 'python.exe' OR Name = 'pythonw.exe'\" "
            "-ErrorAction Stop | Where-Object { $_.CommandLine -match "
            "'(?i)studio\\.py[\"'']?\\s+verify\\b' } | Select-Object -ExpandProperty ProcessId"
        )
        active = subprocess.run(["powershell.exe", "-NoProfile", "-Command", query],
                                capture_output=True, text=True, check=True)
        if active.stdout.strip():
            print("A Studio verifier is active. Finish its run before starting this batch.")
            return 1
        return batch(args.areas)


if __name__ == "__main__":
    sys.exit(main())

