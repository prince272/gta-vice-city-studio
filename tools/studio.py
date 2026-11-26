"""Entry point for inventory, source build and specification-derived gate verification."""
import argparse
import json
import re
import subprocess
import sys
import uuid
import time
if sys.version_info < (3, 12):
    sys.exit("Vice City Studio tools require Python 3.12 or later.")

from service_checks import SUITES, check, service_results

from editor_areas import EDITOR_AREAS, resolve_editor_area
from editor_evidence import (LEASED_AREAS, area_identities, desktop_owner, editor_environment,
                             retained, stopped_observation_passed)
from editor_triage import inspect_attempt
from requirement_stages import targets
from pathlib import Path
from collections import Counter, defaultdict

from installation import digest, inventory
from protected_inputs import player_state
from candidate import current,verification_identity
from storage import ROOT, STATE, save

CASE = re.compile(r"^\|\s*(?:\*\*)?`?([A-Z][A-Z0-9]*(?:-[A-Z]+)*-\d+[A-Z]?)(?:\b|\s)")
FIELD = re.compile(r"^\| `([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9_-]+)+)`")

# Keep recorded evidence addressable when a specification label changes.
REQUIREMENT_SLUGS = {
    # Preserve the original requirement identities while the family rows use
    # the single public Container name after the clean cutover.
    "container-optional-visual-surface": "panel",
    "container-layout-and-hierarchy": "container-group-presets",
    "multilingual-game-text-policy": "english-only-product-policy",
    "multilingual-runtime-implementation": "english-only-runtime-implementation",
    "multilingual-game-text-and-supported-preview-state": "english-text-and-supported-preview-state",
    "enter-incomplete-game-text-or-unicode-user-input": "enter-incomplete-english-product-text-or-unicode-user-input",
}


def slug(label):
    generated = re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")
    return REQUIREMENT_SLUGS.get(generated, generated)


def discover(lines):
    rows = {}
    heading = ""
    section = ""
    families = False
    delivery_table = False

    def add(kind, key, gates, label):
        for gate in gates:
            identity = f"{gate}/{kind}/{key}"
            record = rows.setdefault(identity, dict(gate=gate, name=label, source=[], section=section,
                applicable="Evaluate the conditions at the source references on the selected edition/profile.",
                prerequisite="Gate A verified" if gate == "B" else "See ordered delivery phase and source references",
                implementation=[], tests=[], evidence=[], result="Not Run",
                next="Map each applicable assertion to its consumer and executable test."))
            record["source"].append(number)

    for number, line in enumerate(lines, 1):
        if re.match(r"^#{2,6} ", line):
            heading = line.lstrip("# ").strip()
            if line.startswith("## "):
                section = heading
            families = False
            # Headings bind their full following specification text by source hash.
            gates = "B" if "Gate B" in heading and "Gate A" not in heading else "A"
            add("section", slug(heading), gates, heading)
        if line.startswith("| Phase 7 family |"):
            families = True
            continue
        if families and not line.startswith("|"):
            families = False
        if families and not re.fullmatch(r"[|:\s-]+", line):
            label = line.split("|")[1].strip()
            add("family", slug(label), "AB", label)
        if line.startswith("| Delivery phase |"):
            delivery_table = True
        elif not line.startswith("|"):
            delivery_table = False
        phase = re.match(r"^\| (\d+)\. ([^|]+) \|", line)
        if phase and delivery_table:
            add("phase", phase[1], "B" if phase[1] == "12" else "A", phase[2])
        field = FIELD.match(line)
        if field and "catalogue" in section.lower():
            add("field", field[1], "AB", field[1])
        if not (section.startswith("Phase 12") and line.startswith("|")):
            continue
        label = line.split("|")[1].strip()
        match = CASE.match(line)
        # Some regression tables name a behavior without assigning a case number.
        if not match and (not label or set(label) <= set("- :") or
                          number == len(lines) or lines[number].startswith(("|---", "| ---"))):
            continue
        gates = "A"
        if "Gate B" in label or "Gate B:" in line:
            gates = "AB" if ("Gate A" in line or "Gate B:" in line and "Gate A:" in line) else "B"
        add("case" if match else "regression", match[1] if match else slug(label), gates, label)
    for key, row in rows.items():
        row["targets"] = targets(key, row, lines)
        if row["targets"] == ("webZip",):
            row["gate"] = "B"
            row["prerequisite"] = "Gate A verified"
            canonical = "B/" + key[2:]
            if (key.startswith("A/") and canonical in rows and row["source"] == rows[canonical]["source"]):
                row["sameObligationAs"] = canonical
    return rows


def latest_editor_report():
    path = STATE / "editor-acceptance.json"
    return json.loads(path.read_bytes()) if path.is_file() else {}


def latest_editor_feedback_report():
    path = STATE / "editor-feedback.json"
    return json.loads(path.read_bytes()) if path.is_file() else {}


def legacy_attempt_time(name, receipt):
    # The original area directory is created before its Running checkpoint.
    # An index may copy an old receipt during a later batch.
    try:
        observation = (ROOT / receipt["evidence"]).resolve()
        if (not observation.is_relative_to((ROOT / "out/test-runs/editor-only").resolve())
                or observation.name != name + ".json" or observation.parent.name != name):
            return None
        birth = getattr(observation.parent.stat(), "st_birthtime_ns", None)
        if birth is not None:
            return birth
        # On hosts without a creation time, completed observations from the
        # single desktop are ordered by write time. An interruption has none.
        if receipt.get("outcome") != "Running":
            return observation.stat().st_mtime_ns
    except (OSError, KeyError, TypeError, ValueError):
        pass
    return None


def attempt_number(receipt):
    number = receipt.get("attempt") if isinstance(receipt, dict) else None
    return number if type(number) is int and number > 0 else 0


def latest_attempts(formal, feedback):
    latest = formal.copy()
    for name, check in feedback.items():
        other = formal.get(name)
        if other is None or other == check:
            latest[name] = check
            continue
        a, b = attempt_number(other), attempt_number(check)
        if a == b == 0:
            a, b = legacy_attempt_time(name, other), legacy_attempt_time(name, check)
        if a is None or b is None or a == b:
            # Conflicting receipts without a reliable order need a fresh run.
            latest.pop(name, None)
        elif b > a:
            latest[name] = check
    return latest


def latest_editor_checks(include_feedback=False):
    formal = latest_editor_report().get("focusedChecks", {})
    if not include_feedback:
        return formal
    return latest_attempts(formal, latest_editor_feedback_report().get("focusedChecks", {}))


def editor_dependencies():
    return area_identities(EDITOR_AREAS, editor_environment())


def eligible_editor_receipt(receipt, script, candidate, specification):
    return (isinstance(receipt, dict) and receipt.get("outcome") == "Passed"
            and receipt.get("dependencies") and receipt.get("script") == script
            and receipt.get("specification") == specification and receipt.get("candidate")
            and (candidate is None or receipt["candidate"] == candidate))


def accepted_editor_checks(receipts, candidate, specification, dependencies):
    """Passing candidate=None permits development reuse with the original provenance."""
    return {name: receipt for name, (script, _) in EDITOR_AREAS.items()
            if eligible_editor_receipt(receipt := receipts.get(name), script, candidate, specification)
            and receipt["dependencies"] == dependencies.get(name) and retained(ROOT, name, receipt)}


def pending_editor_requirements(rows, coverage, checks):
    pending = []
    for key, row in rows.items():
        if "editor" not in targets(key, row):
            continue
        mapping = coverage["requirements"].get(key, {}).get("editorAcceptance", {})
        required = mapping.get("requiredAreas", [])
        if (row.get("stageReviewRequired") or mapping.get("mapping") != "Complete" or mapping.get("assertions") != coverage.get("specification") or not required
                or any(name not in checks or checks[name]["specification"] != mapping.get("assertions") or key[2:] not in EDITOR_AREAS[name][1] for name in required)):
            pending.append(key)
    return sorted(pending)


def editor_child(command, output):
    """Preserve an interrupted attempt, but checkpoint ordinary runner failures."""
    try:
        code = subprocess.call(command, cwd=ROOT)
    except OSError:
        return None, {}, "EDITOR_LAUNCH_FAILED"
    try:
        if output.resolve() != output:
            return code, {}, "EDITOR_ARTIFACT_UNAVAILABLE"
        observed = json.loads(output.read_bytes())
    except OSError:
        return code, {}, "EDITOR_OBSERVATION_UNAVAILABLE"
    except (ValueError, RecursionError):
        return code, {}, "EDITOR_OBSERVATION_INVALID"
    if not isinstance(observed, dict):
        return code, {}, "EDITOR_OBSERVATION_INVALID"
    return code, observed, None


def stopped_through_batch(checks):
    return bool(checks) and all(type(r.get("gameplaySessionsStarted")) is int
                                and r["gameplaySessionsStarted"] == 0 for r in checks.values())


def verify_editor(area=None, *additional_areas, resume=False, plan=False, acceptance=False):
    requested = list(dict.fromkeys((area, *additional_areas))) if area else list(EDITOR_AREAS)
    selected = list(dict.fromkeys(resolve_editor_area(name, EDITOR_AREAS) for name in requested))
    unknown = sorted(set(selected) - EDITOR_AREAS.keys())
    if unknown:
        raise ValueError("Unregistered editor area(s): " + ", ".join(unknown))
    feedback_run = area is not None and not acceptance
    if not current(feedback_run):
        print("Build the current renderer with npm.cmd run build before verification.")
        return 1
    spec = ROOT / "Prompt.md"
    rows = discover(spec.read_text(encoding="utf-8-sig").splitlines())
    specification = digest(spec)
    coverage = json.loads((ROOT / "docs/coverage.json").read_bytes())
    for name in selected:
        _, requirements = EDITOR_AREAS[name]
        for requirement in requirements:
            key = "A/" + requirement
            if key not in rows or key not in coverage["requirements"]:
                raise ValueError("Reconcile the missing requirement " + key)
    candidate = verification_identity()
    formal = latest_editor_report().get("focusedChecks", {})
    feedback = latest_editor_feedback_report().get("focusedChecks", {})
    latest = latest_attempts(formal, feedback) if feedback_run else formal
    reuse_candidate = candidate if acceptance else None
    if plan and not any(eligible_editor_receipt(latest.get(name), EDITOR_AREAS[name][0], reuse_candidate, specification)
                        for name in selected):
        print("Host checks deferred to execution. No selected receipt qualifies for reuse.")
        dependencies = {}
    else:
        dependencies = editor_dependencies()
    requested_receipts = {name: latest.get(name) for name in selected}
    matches = accepted_editor_checks(requested_receipts, reuse_candidate, specification, dependencies)
    pending = [name for name in selected if not resume or name not in matches]
    print("Candidate", candidate)
    print("Matching receipts", {name: matches[name]["candidate"] for name in selected if name in matches})
    print("Scheduled", pending, flush=True)
    if plan:
        return 0
    if not pending:
        final_candidate = verification_identity()
        if not current(feedback_run):
            return 1
        confirmed = accepted_editor_checks(latest_editor_checks(feedback_run),
                                           final_candidate if acceptance else None, digest(spec), editor_dependencies())
        return 0 if all(name in confirmed for name in selected) else 1
    run_dir = ROOT / "out/test-runs/editor-only" / uuid.uuid4().hex
    run_dir.mkdir(parents=True)
    index = STATE / ("editor-feedback.json" if feedback_run else "editor-acceptance.json")
    scope = ("focused-feedback" if feedback_run else
             "full-editor" if not area else selected[0] if len(selected) == 1 else "editor-areas")
    report = dict(scope=scope, candidate=candidate, specification=specification, planned=pending,
                  checks={}, focusedChecks={**feedback, **latest} if feedback_run else latest,
                  editorAcceptance="Not evaluated" if feedback_run else "Incomplete",
                  build=json.loads((STATE / "studio-build.json").read_bytes()))
    inputs = dependencies
    sampled_candidate = candidate
    changed_during_check = set()
    for name in pending:
        script, requirements = EDITOR_AREAS[name]
        area_candidate = verification_identity()
        if not current(feedback_run) or digest(spec) != specification:
            break
        if area_candidate != sampled_candidate:
            inputs = editor_dependencies()
        directory = run_dir / name
        directory.mkdir()
        output = directory / (name + ".json")
        attempt = 1 + max(attempt_number(formal.get(name)), attempt_number(feedback.get(name)))
        receipt = dict(outcome="Running", attempt=attempt, candidate=area_candidate, specification=specification,
                       dependencies=inputs[name], script=script, evidence=output.relative_to(ROOT).as_posix(),
                       build=json.loads((STATE / "studio-build.json").read_bytes()))
        latest[name] = receipt
        report["focusedChecks"][name] = receipt
        report["checks"][name] = receipt
        save(index, report)  # Supersede an earlier pass before launching, even on interruption.
        save(run_dir / "report.json", report)
        player_before = player_state()
        start = time.monotonic()
        invocation = ["node", "--experimental-strip-types", script, str(output)]
        if name in LEASED_AREAS:
            invocation.append("--require-qa-lease")
        exit_code, observed, runner_error = editor_child(invocation, output)
        journey_finished = time.monotonic()
        player_after = player_state()
        starts = observed.get("gameplaySessionsStarted")
        sha256 = None
        captures = {}
        try:
            if output.is_file() and output.resolve() == output:
                sha256 = digest(output)
            for capture in directory.glob("*.png"):
                if capture.resolve() != capture or not capture.is_file():
                    runner_error = "EDITOR_ARTIFACT_UNAVAILABLE"
                    break
                captures[capture.name] = digest(capture)
        except OSError:
            runner_error = "EDITOR_ARTIFACT_UNAVAILABLE"
        if runner_error:
            receipt["runnerError"] = runner_error
        passed = (not runner_error and sha256 and exit_code == 0
                  and stopped_observation_passed(observed) and player_before == player_after)
        inputs = editor_dependencies()
        sampled_candidate = verification_identity()
        if receipt["dependencies"] != inputs[name] or not current(feedback_run) or digest(spec) != specification:
            changed_during_check.add(name)
        finished = time.monotonic()
        receipt.update(outcome="Invalidated" if name in changed_during_check else ("Passed" if passed else "Failed"),
                       exitCode=exit_code, seconds=round(finished - start, 3),
                       journeySeconds=round(journey_finished - start, 3),
                       evidenceSeconds=round(finished - journey_finished, 3),
                       gameplaySessionsStarted=starts, playerBefore=player_before, playerAfter=player_after,
                       sha256=sha256, captures=captures)
        save(output.with_suffix(".receipt.json"), receipt)
        save(index, report)
        save(run_dir / "report.json", report)
    final_candidate = verification_identity()
    final_dependencies = editor_dependencies() if final_candidate != sampled_candidate else inputs
    final_specification = digest(spec)
    report["changedAreaDependencies"] = sorted(changed_during_check | {
        name for name in selected if latest.get(name, {}).get("dependencies") != final_dependencies[name]})
    ready = len(report["checks"]) == len(pending) and final_specification == specification and current(feedback_run)
    if feedback_run:
        validated = accepted_editor_checks(latest, None, final_specification, final_dependencies)
        report.update(finalCandidate=final_candidate,
                      changedAreaDependencies=report["changedAreaDependencies"],
                      validatedAreas=sorted(name for name in selected if name in validated),
                      gameplayStayedStopped=stopped_through_batch(report["checks"]))
        save(run_dir / "report.json", report)
        save(index, report)
        print(f"Focused feedback complete. Report {run_dir / 'report.json'}")
        return 0 if ready and all(name in validated for name in selected) else 1
    accepted = accepted_editor_checks(latest, final_candidate, final_specification, final_dependencies)
    missing = sorted(EDITOR_AREAS.keys() - accepted.keys())
    remaining = pending_editor_requirements(rows, coverage, accepted)
    complete = ready and not missing and not remaining and current()
    report.update(finalCandidate=final_candidate, missingEditorAreas=missing,
                  pendingRequirements=remaining, editorAcceptance="Passed" if complete else "Incomplete",
                  gameplayStayedStopped=stopped_through_batch(report["checks"]))
    save(run_dir / "report.json", report)
    save(index, report)
    validated = accepted_editor_checks(latest, None if feedback_run else final_candidate,
                                       final_specification, final_dependencies)
    print(f"Editor acceptance {report['editorAcceptance']}. Report {run_dir / 'report.json'}")
    return 0 if complete or (area and ready and all(name in validated for name in selected)) else 1


def current_editor_problems(latest, specification, dependencies):
    problems = {}
    for area, (script, _) in EDITOR_AREAS.items():
        receipt = latest.get(area)
        if not isinstance(receipt, dict) or receipt.get("outcome") not in ("Failed", "Running"):
            continue
        if (not dependencies.get(area) or receipt.get("dependencies") != dependencies[area]
                or receipt.get("specification") != specification or receipt.get("script") != script
                or not isinstance(receipt.get("evidence"), str)):
            continue
        path = Path(receipt["evidence"])
        directory = path.parent.parent if path.parent.name == area else path.parent
        original = inspect_attempt(ROOT, directory, area, expected_receipt=receipt)
        if original["status"] == "FAIL" or any(f["id"] == "EDITOR.UNFINISHED" for f in original["findings"]):
            problems[area] = receipt["outcome"]
    return problems


def requirement_progress(rows, coverage, latest, development, exact, problems):
    """Separate declared implementation, partial witnesses and stage acceptance."""
    bindings = defaultdict(Counter)
    binding_stages = defaultdict(lambda: defaultdict(Counter))
    path = STATE / "main-menu-bindings.json"
    if path.exists():
        for binding in json.loads(path.read_bytes()).get("bindings", []):
            key = "A/field/" + binding["field"]
            bindings[key][binding["editorImplementation"]] += 1
            for dimension in ("editorVerification", "runtimeIntegration", "runtimeVerification"):
                binding_stages[key][dimension][binding[dimension]] += 1
    mapped = defaultdict(list)
    for name, (_, requirements) in EDITOR_AREAS.items():
        for requirement in requirements:
            mapped["A/" + requirement].append(name)
    records = {}
    for key, row in rows.items():
        prior = coverage["requirements"].get(key, {})
        mapping = prior.get("editorAcceptance", {})
        hosts = targets(key, row)
        areas = mapped[key]
        counts = bindings[key]
        implementation = prior.get("implementationStatus", "Unmapped")
        if counts.get("Implemented") or prior.get("implementation"):
            if implementation == "Unmapped":
                implementation = "Partially implemented"
        elif counts and implementation == "Unmapped":
            implementation = "Not implemented on Main Menu"
        if "editor" not in hosts:
            status = "Not applicable to editor"
        elif row.get("stageReviewRequired") or prior.get("blocker"):
            status = "Blocked"
        elif any(problems.get(a) == "Running" for a in areas):
            status = "Interrupted or running"
        elif any(problems.get(a) == "Failed" for a in areas):
            status = "Failed"
        elif any(a in latest and a not in development for a in areas):
            status = "Stale"
        elif mapping.get("mapping") == "Complete" and mapping.get("requiredAreas") and all(
                a in development and a in areas and development[a]["specification"] == mapping.get("assertions") for a in mapping["requiredAreas"]):
            status = "Passed"
        elif any(a in development for a in areas):
            status = "Partially verified"
        else:
            status = "Unverified"
        records[key] = dict(implementation=implementation, mainMenuBindings=dict(counts),
                            lastBindingInventory=binding_stages[key], targets=hosts, editorVerification=status, mappedAreas=areas,
                            exactAreas=[a for a in areas if a in exact],
                            historicalProductResult=prior.get("result", "Not Run"),
                            blocked=prior.get("blocker"), stageVerification={
                                host: (status if host == "editor" else "Unverified") for host in hosts})
    return records


def editor_status(requirement=None):
    rows = discover((ROOT / "Prompt.md").read_text(encoding="utf-8-sig").splitlines())
    coverage = json.loads((ROOT / "docs/coverage.json").read_bytes())
    candidate = verification_identity()
    spec = digest(ROOT / "Prompt.md")
    latest = latest_editor_checks(True)
    formal_checks = latest_editor_report().get("focusedChecks", {})
    dependencies = editor_dependencies() if (latest or formal_checks) and current(True) else {}
    valid = accepted_editor_checks(latest, None, spec, dependencies)
    exact = accepted_editor_checks(formal_checks, candidate, spec, dependencies)
    problems = current_editor_problems(latest, spec, dependencies)
    progress = requirement_progress(rows, coverage, latest, valid, exact, problems)
    if requirement:
        if requirement not in progress:
            raise SystemExit("Unknown requirement " + requirement)
        print(json.dumps(dict(progress[requirement], source=rows[requirement]["source"]), indent=2))
    else:
        print(json.dumps(dict(candidate=candidate, requirements=len(rows), registeredAreas=len(EDITOR_AREAS),
                              reusableAreas=len(valid), exactAreas=len(exact),
                              outstandingEditorRequirements=len(pending_editor_requirements(rows, coverage, valid)),
                              editorVerification=Counter(r["editorVerification"] for r in progress.values())), indent=2))


def verify(gate,fresh=False):
    # Publish an incomplete decision before reading inputs or launching suites.
    # An exception or a killed process must never leave yesterday's green gate.
    path = STATE / "completion.json"
    if path.is_file():
        archive = ROOT / "out/test-runs/product-gates" / (digest(path) + ".json")
        if not archive.exists():
            archive.parent.mkdir(parents=True, exist_ok=True)
            archive.write_bytes(path.read_bytes())
    decision = dict(scope=gate, gateA="Incomplete", gateB="Deferred", embeddedSuite="Not Run",
                    status="Checking prerequisites")
    save(path, decision)
    try:
        return verify_product(gate, fresh)
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        save(path, dict(decision, status="Blocked", error=str(error)))
        print("Product verification blocked:", error, file=sys.stderr)
        return 1


def verify_product(gate, fresh):
    editor_path = STATE / "editor-acceptance.json"
    editor = json.loads(editor_path.read_text(encoding="utf-8")) if editor_path.is_file() else {}
    spec = ROOT / "Prompt.md"
    lines = spec.read_text(encoding="utf-8-sig").splitlines()
    rows = discover(lines)
    identity = digest(spec)
    coverage_path = ROOT / "docs/coverage.json"
    previous = json.loads(coverage_path.read_text(encoding="utf-8"))
    editor_candidate = verification_identity()
    latest = editor.get("focusedChecks", {})
    dependencies = {}
    environment_error = None
    try:
        if current() and any(r.get("dependencies") for r in latest.values()):
            dependencies = editor_dependencies()
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        environment_error = str(error)
    valid = accepted_editor_checks(latest, None, identity, dependencies)
    focused = {name: receipt for name, receipt in valid.items() if receipt["candidate"] == editor_candidate}
    pending = pending_editor_requirements(rows, previous, focused)
    if not current() or EDITOR_AREAS.keys() - focused.keys() or pending:
        missing = sorted(EDITOR_AREAS.keys() - focused.keys())
        save(STATE / "completion.json", dict(scope=gate, candidate=editor_candidate, specification=identity,
             gateA="Incomplete", gateB="Deferred", embeddedSuite="Not Run", environmentError=environment_error,
             editorAcceptance="Incomplete", missingEditorAreas=missing, pendingEditorRequirements=pending,
             requirements=len(rows), developmentAreas=sorted(valid), formalAreas=sorted(focused),
             resultCounts={"Not Run": len(rows)}))
        print("Gate A Incomplete; Gate B Deferred. Complete the focused stopped-editor checks "
              "and requirement mappings on the current candidate before Play Game verification.")
        return 1
    from product_gate import verify_ready

    editor_rows = rows.copy()

    def validate_editor(candidate):
        checked = accepted_editor_checks(focused, candidate, identity, editor_dependencies())
        return {} if pending_editor_requirements(editor_rows, previous, checked) else checked

    return verify_ready(gate, fresh, rows, previous, editor_candidate, identity, validate_editor, service_results)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    diagnostics = {
        "caption-resource-redo": ("main-menu-text", "--caption-resource-redo"),
        "disabled-caption-size": ("main-menu-state-typography", "--disabled-caption-size"),
        "caption-colour-peers": ("main-menu-appearance", "--caption-colour-peers"),
        "placement-publication": ("main-menu-placement", "--publication-diagnostic"),
        "selection-nudge": ("main-menu-containers", "--selection-nudge"),
        "selection-actions": ("main-menu-containers", "--selection-actions"),
        "selection-layout": ("main-menu-containers", "--selection-layout"),
        "shared-heading-paint": ("shared-caption-typography", "--shared-heading-paint"),
        "selection-typography": ("shared-caption-typography", "--selection-typography"),
        "selection-limits": ("main-menu-containers", "--selection-limits"),
        "selection-visibility": ("main-menu-containers", "--selection-visibility"),
        "stroke-reset": ("main-menu-image-geometry", "--stroke-reset"),
        "parent-reset": ("main-menu-containers", "--parent-reset"),
        "shared-image-bounds": ("shared-image-design", "--shared-image-bounds"),
        "shared-image-surface": ("shared-image-design", "--shared-image-surface"),
        "shared-image-layout": ("shared-image-design", "--shared-image-layout"),
        "wide-crop": ("main-menu-imported-images", "--wide-crop"),
        "logo-flip": ("main-menu-image-geometry", "--logo-flip"),
        "heading-duplicate": ("main-menu-heading", "--heading-duplicate"),
    }
    sub.add_parser("diagnose").add_argument("interaction", choices=diagnostics)
    triage = sub.add_parser("triage", help="Inspect a retained stopped-editor run without launching Studio")
    triage.add_argument("run", type=Path, help="Run directory under out/test-runs/editor-only")
    triage.add_argument("area", help="Registered stopped-editor area or unique alias")
    triage.add_argument("--json", action="store_true", help="Print bounded machine-readable evidence")
    sub.add_parser("inventory")
    sub.add_parser("build")
    sub.add_parser("doctor", help="Read-only checks of host, dependencies and build prerequisites").add_argument(
        "--json", action="store_true", help="Print the structured environment report")
    checks = sub.add_parser("check", help="Run registered service and verifier tests")
    checks.add_argument("--suite", choices=[s.name for s in SUITES], action="append", default=[],
                        help="Limit execution to this suite (repeatable)")
    checks.add_argument("--list", action="store_true", help="Show selected suites and check discovery without execution")
    checks.add_argument("--json", action="store_true", help="Print the structured suite report")
    sub.add_parser("status").add_argument("requirement", nargs="?")
    verify_args=sub.add_parser("verify")
    verify_mode=verify_args.add_mutually_exclusive_group(required=True)
    verify_mode.add_argument("--gate", choices=["A", "final"])
    verify_mode.add_argument("--editor-only", action="store_true",
                             help="Use only the real Windows editor checks and report gameplay starts.")
    verify_args.add_argument("--editor-area", action="append", metavar="AREA",
                             help="Run a focused editor area. Repeat to check several areas in one report.")
    verify_args.add_argument("--fresh",action="store_true",help="Execute the embedded Windows suite even with a matching receipt.")
    args = parser.parse_args()
    if args.command == "diagnose":
        with desktop_owner():
            if not current():
                sys.exit("Build the current renderer before the diagnostic.")
            directory = ROOT / "out/test-runs/editor-only" / ("diagnostic-" + uuid.uuid4().hex)
            directory.mkdir(parents=True)
            start = time.monotonic()
            player = player_state()
            area, flag = diagnostics[args.interaction]
            output = directory / (args.interaction + ".json")
            status, observed, error = editor_child(
                ["node", "--experimental-strip-types", EDITOR_AREAS[area][0], str(output), flag], output)
            print(f"{output}: {time.monotonic()-start:.1f}s")
            if error:
                print(error, file=sys.stderr)
            sys.exit(int(bool(error or status or not stopped_observation_passed(observed) or player != player_state())))
    if args.command == "doctor":
        from project_health import doctor
        sys.exit(doctor(args.json))
    if args.command == "check":
        sys.exit(check(args.suite, args.json, args.list))
    if args.command == "triage":
        from editor_triage import run
        sys.exit(run(ROOT, args.run, resolve_editor_area(args.area, EDITOR_AREAS), args.json))
    if args.command == "status":
        sys.exit(editor_status(args.requirement))
    if args.command == "verify":
        args.editor_area = [resolve_editor_area(name, EDITOR_AREAS) for name in (args.editor_area or ())]
        unknown_areas = sorted(set(args.editor_area or ()) - EDITOR_AREAS.keys())
        if unknown_areas:
            parser.error("unregistered editor area(s): " + ", ".join(unknown_areas))
        if args.editor_only:
            if args.fresh:
                parser.error("--fresh is for the product gate verifier")
            with desktop_owner():
                sys.exit(verify_editor(*(args.editor_area or ())))
        if args.editor_area:
            parser.error("--editor-area requires --editor-only")
        with desktop_owner():
            sys.exit(verify(args.gate,args.fresh))
    if args.command == "inventory":
        current = inventory(ROOT / "game-data")
        path = STATE / "installation.json"
        if path.exists():
            if json.loads(path.read_text())["entries"] != current["entries"]:
                sys.exit("Protected installation differs from baseline. Review changes before replacing it.")
        save(path, current)
        print(current["sha256"])
    else:
        sys.exit(subprocess.call([sys.executable, ROOT / "tools/build.py"]))
