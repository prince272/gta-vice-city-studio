"""Explain one retained stopped-editor attempt without starting Studio or writing receipts."""
import hashlib
import json
import os
import re
from pathlib import Path

from editor_areas import EDITOR_AREAS, resolve_editor_area
from editor_evidence import CLEANUP_ERRORS, retained_pass_contents


RUNNER_ERRORS = {
    "EDITOR_LAUNCH_FAILED": ("The verifier could not launch the journey process.",
                             "Check the Node executable, journey entry point and process launch context."),
    "EDITOR_OBSERVATION_UNAVAILABLE": ("The verifier could not read a child observation at checkpoint time.",
                                       "Check whether the journey started and reached its observation writer."),
    "EDITOR_OBSERVATION_INVALID": ("The verifier received an invalid child observation.",
                                   "Inspect the journey writer and the expected JSON object shape."),
    "EDITOR_ARTIFACT_UNAVAILABLE": ("The verifier could not fingerprint a run artifact.",
                                    "Check the area directory for missing or inaccessible artifacts."),
}


class Unavailable(Exception):
    """A fixed diagnostic message that may safely be included in output."""


def read_record(path, label, expected_digest=None):
    # Apply the bound while reading, including if a writer replaced the file.
    limit = 16 * 1024 * 1024
    try:
        if path.resolve() != path:
            raise Unavailable(f"The {label} path redirects outside its recorded location.")
        with path.open("rb") as stream:
            size = os.fstat(stream.fileno()).st_size
            if size > limit:
                raise Unavailable(f"The {label} exceeds the 16 MiB diagnostic limit.")
            raw = stream.read(size + 1)
    except OSError:
        raise Unavailable(f"The {label} is missing or unreadable.") from None
    if len(raw) != size:
        raise Unavailable(f"The {label} changed during inspection.")
    if expected_digest is not None and hashlib.sha256(raw).hexdigest() != expected_digest:
        raise Unavailable(f"The {label} digest differs from the receipt.")
    try:
        record = json.loads(raw)
    except (ValueError, RecursionError):
        raise Unavailable(f"The {label} contains invalid JSON.") from None
    if not isinstance(record, dict):
        raise Unavailable(f"The {label} must be a JSON object.")
    return record


def finding(identifier, actual, action):
    return {"id": "EDITOR." + identifier, "actual": actual, "nextAction": action}


def journey_failure(error, script):
    # Only emit classifications, numeric measurements and reviewed source paths.
    # Exceptions can contain host paths, installation data, selectors and entire DOM snapshots.
    headline = error.partition("\n")[0][:512]
    timeout = re.fullmatch(r"(?:TimeoutError:\s*)?(?:[\w.]+:\s*)?Timeout (\d{1,9})\s*ms exceeded\.?",
                           headline.strip(), re.I)
    if timeout:
        item = finding("WAIT_TIMEOUT", f"A wait expired after {timeout[1]} ms.",
                       "Inspect the waiting condition at the recorded frame and compare it with the last observation.")
    elif headline.startswith("AssertionError"):
        item = finding("ASSERTION", "The journey recorded an assertion mismatch.",
                       "Compare the expected value at the assertion with the retained observation and fixture state.")
    else:
        item = finding("JOURNEY_ERROR", "The journey recorded an exception.",
                       "Inspect the exception in the local observation and trace its first project frame.")
    normalized = error[:65536].replace("\\", "/")
    sources = "|".join(re.escape(path) for path in (script, "tests/e2e/stopped-editor.mjs"))
    frame = re.search(r"^\s*at [^\n]*?(?<![\w.-])(" + sources + r"):(\d{1,8}):(\d{1,8})\)?\s*$",
                      normalized, re.MULTILINE)
    if frame:
        item["location"] = {"file": frame[1], "line": int(frame[2]), "column": int(frame[3])}
    return item


def inspect_attempt(root, directory, area, expected_receipt=None):
    area = resolve_editor_area(area)
    result = dict(schemaVersion=1, scope="historical stopped-editor attempt", status="BLOCKED", findings=[])
    findings = result["findings"]
    try:
        if area not in EDITOR_AREAS:
            raise Unavailable("The area is absent from the stopped-editor registry.")
        script, requirements = EDITOR_AREAS[area]
        result.update(area=area, test=script)
        runs = root.resolve() / "out/test-runs/editor-only"
        directory = (root / directory).absolute()
        if directory.parent != runs or directory.resolve() != directory:
            raise Unavailable("Select one original run directory under out/test-runs/editor-only.")
        report = read_record(directory / "report.json", "run report")
        checks = report.get("checks")
        receipt = checks.get(area) if isinstance(checks, dict) else None
        if not isinstance(receipt, dict):
            raise Unavailable("The run report has no local attempt for this area.")
        if expected_receipt is not None and receipt != expected_receipt:
            raise Unavailable("The indexed attempt differs from the original run report.")
        path = directory / area / (area + ".json")
        # Some older runs kept the observation next to the run report.
        if receipt.get("evidence") == (directory / path.name).relative_to(root).as_posix():
            path = directory / path.name
        if receipt.get("evidence") != path.relative_to(root).as_posix() or receipt.get("script") != script:
            raise Unavailable("The registered script or observation path differs from the run receipt.")
        if receipt.get("outcome") == "Running":
            findings.append(finding("UNFINISHED", "The report contains the start checkpoint only.",
                                    "Check the desktop owner and wait for completion or investigate the interruption."))
            return result
        if read_record(path.with_suffix(".receipt.json"), "archived receipt") != receipt:
            raise Unavailable("The archived receipt differs from the run report.")
        candidate = receipt.get("candidate")
        if isinstance(candidate, str) and re.fullmatch("[0-9a-f]{64}", candidate):
            result["candidate"] = candidate
        outcome = receipt.get("outcome")
        if outcome == "Invalidated":
            findings.append(finding("INVALIDATED", "Verification inputs changed during this attempt.",
                                    "Stabilize the inputs and rerun the affected area in feedback mode."))
            return result
        if outcome not in ("Failed", "Passed"):
            raise Unavailable("The run receipt contains an unknown outcome.")
        rerun = ["python", "scripts/verify_editor_batch.py", "--areas", area, "--feedback"]
        runner_error = receipt.get("runnerError")
        if outcome == "Failed" and isinstance(runner_error, str) and runner_error in RUNNER_ERRORS:
            actual, next_action = RUNNER_ERRORS[runner_error]
            findings.append(dict(id=runner_error, actual=actual, nextAction=next_action, evidenceField="runnerError",
                                 classificationConfidence="Recorded verifier checkpoint"))
            result.update(status="FAIL", rootCause="Unconfirmed", reproduce=rerun)
            return result
        if not isinstance(receipt.get("sha256"), str):
            raise Unavailable("The verifier did not retain a digest for the observation.")
        observed = read_record(path, "observation", receipt["sha256"])
        result["evidence"] = receipt["evidence"] if re.fullmatch("[0-9a-f]{32}", directory.name) else path.name
        observation_checks = observed.get("checks", [])
        if isinstance(observation_checks, list):
            result["recordedChecks"] = len(observation_checks)
            if observation_checks and isinstance(observation_checks[-1], dict):
                fields = observation_checks[-1].get("fields")
                if isinstance(fields, (list, dict)):
                    result["lastMappedFields"] = [r[6:] for r in requirements if r.startswith("field/") and r[6:] in fields]
        error_key = next((key for key in ("error", "failure")
                          if isinstance(observed.get(key), str) and observed[key]), None)
        if error_key:
            item = journey_failure(observed[error_key], script)
            item.update(evidenceField=error_key, classificationConfidence="Recorded exception")
            findings.append(item)
        if observed.get("fixtureError"):
            findings.append(finding("FIXTURE", "The fixture reported a failure.",
                                    "Inspect the fixture diagnostic and its exit status."))
        if any(observed.get(key) for key in CLEANUP_ERRORS):
            findings.append(finding("CLEANUP", "Cleanup or recovery reported a failure.",
                                    "Inspect teardown and confirm the lease and protected state before retrying."))
        if receipt.get("playerBefore") != receipt.get("playerAfter"):
            findings.append(finding("PROTECTED_PLAYER", "The protected player fingerprints differ.",
                                    "Compare both recorded fingerprints and investigate the writer before another host run."))
        starts = observed.get("gameplaySessionsStarted")
        if type(starts) is int and starts > 0:
            findings.append(finding("GAMEPLAY_STARTED", f"The observation recorded {starts} gameplay starts.",
                                    "Trace the path that issued Play Game in this stopped-editor journey."))
        if outcome == "Failed":
            if not findings:
                code = receipt.get("exitCode")
                actual = f"The child exited with code {code}." if type(code) is int and code else "The runner rejected the observation."
                findings.append(finding("RUNNER_FAILURE", actual,
                                        "Inspect the child exit, observed outcome, zero-gameplay count and protected fingerprints."))
            result.update(status="FAIL", rootCause="Unconfirmed", reproduce=rerun)
            return result
        if findings or not retained_pass_contents(path, receipt, observed):
            raise Unavailable("The recorded pass contradicts the retained observation, captures or runner safeguards.")
        result["status"] = "PASS"
    except (Unavailable, OSError, RuntimeError, ValueError) as exc:
        actual = str(exc) if isinstance(exc, Unavailable) else "The original evidence path could not be resolved."
        findings.append(finding("EVIDENCE_UNAVAILABLE", actual,
                                "Inspect the original run and recover the matching evidence or run fresh feedback."))
    return result


def run(root, directory, area, json_output=False):
    result = inspect_attempt(Path(root).resolve(), Path(directory), area)
    if json_output:
        print(json.dumps(result, ensure_ascii=True, indent=2))
    else:
        print(f"{result['status']}  {result.get('area', 'Unknown area')}  ({result['scope']})")
        for item in result["findings"]:
            print(f"  {item['id']}  {item['actual']}")
            if frame := item.get("location"):
                print(f"    {frame['file']}:{frame['line']}:{frame['column']}")
            print("    " + item["nextAction"])
        if result.get("lastMappedFields"):
            print("  Last observed fields: " + ", ".join(result["lastMappedFields"]))
        if command := result.get("reproduce"):
            print("  Reproduce after investigation: " + " ".join(command))
    return {"PASS": 0, "FAIL": 1, "BLOCKED": 2}[result["status"]]
