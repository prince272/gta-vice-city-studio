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

from service_checks import SUITES, check

from editor_areas import EDITOR_AREAS, resolve_editor_area, screen_editor_areas
from development_evidence import BASELINE, evidence_path, evidence_report
from editor_evidence import (LEASED_AREAS, area_identities, desktop_owner, editor_environment,
                             retained, stopped_observation_passed)
from editor_triage import inspect_attempt
from requirement_stages import source_digest, targets
from pathlib import Path
from collections import Counter, defaultdict

from installation import digest, inventory
from protected_inputs import player_state
from candidate import current,verification_identity
from storage import ROOT, STATE, save

CASE = re.compile(r"^\|\s*(?:\*\*)?`?([A-Z][A-Z0-9]*(?:-[A-Z]+)*-\d+[A-Z]?)(?:\b|\s)")
FIELD = re.compile(r"^\| `([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9_-]+)+)`")
DELIVERY_REQUIREMENT = re.compile(r"^\| `([AB])/phase/(\d+)` \| ([^|]+) \|")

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
    "screen-by-screen-delivery-framework": "authoritative-delivery-sequence-visual-editor-first-embedded-game-verification-web-export-last",
    "consistent-folder-and-file-naming-mandatory-across-delivery-stages": "consistent-folder-and-file-naming-mandatory-across-all-twelve-phases",
    "input-validation-and-control-evidence-by-screen": "input-validation-and-control-evidence-across-the-twelve-phases",
}


def slug(label):
    generated = re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")
    generated = re.sub(r"\btechnical-section-(?=\d)", "phase-", generated)
    return REQUIREMENT_SLUGS.get(generated, generated)


def discover(lines):
    rows = {}
    heading = ""
    section = ""
    families = False

    def add(kind, key, gates, label):
        for gate in gates:
            identity = f"{gate}/{kind}/{key}"
            record = rows.setdefault(identity, dict(gate=gate, name=label, source=[], section=section,
                applicable="Evaluate the conditions at the source references on the selected edition/profile.",
                prerequisite="Whole-product Gate A Verified" if gate == "B" else "See the applicable screen or product acceptance stage",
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
        if line.startswith("| Element family |"):
            families = True
            continue
        if families and not line.startswith("|"):
            families = False
        if families and not re.fullmatch(r"[|:\s-]+", line):
            label = line.split("|")[1].strip()
            add("family", slug(label), "AB", label)
        if original := DELIVERY_REQUIREMENT.match(line):
            add("phase", original[2], original[1], original[3])
        field = FIELD.match(line)
        if field and "catalogue" in section.lower():
            add("field", field[1], "AB", field[1])
        if not (section.startswith("Technical section 12") and line.startswith("|")):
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
        row["assertionHash"] = source_digest(row, lines)
        row["targets"] = targets(key, row, lines)
        if row["targets"] == ("webZip",):
            row["gate"] = "B"
            row["prerequisite"] = "Whole-product Gate A Verified"
            canonical = "B/" + key[2:]
            if (key.startswith("A/") and canonical in rows and row["source"] == rows[canonical]["source"]):
                row["sameObligationAs"] = canonical
    return rows


def latest_editor_report():
    return evidence_report(STATE, "editor-acceptance.json")


def latest_editor_feedback_report():
    return evidence_report(STATE, "editor-feedback.json")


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
        if a == b:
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
            and receipt.get("baseline") == BASELINE and attempt_number(receipt)
            and receipt.get("dependencies") and receipt.get("script") == script
            and receipt.get("specification") == specification and receipt.get("candidate")
            and (candidate is None or receipt["candidate"] == candidate))


def accepted_editor_checks(receipts, candidate, specification, dependencies):
    """Passing candidate=None permits development reuse with the original provenance."""
    return {name: receipt for name, (script, _) in EDITOR_AREAS.items()
            if eligible_editor_receipt(receipt := receipts.get(name), script, candidate, specification)
            and receipt["dependencies"] == dependencies.get(name) and retained(ROOT, name, receipt)}


def formal_editor_checks(formal, feedback, candidate, specification, dependencies):
    latest = latest_attempts(formal, feedback)
    problems = current_editor_problems(latest, specification, dependencies)
    return {name: receipt for name, receipt in accepted_editor_checks(formal, candidate, specification, dependencies).items()
            if receipt.get("verificationMode") == "acceptance" and name in latest and name not in problems}


def pending_editor_requirements(rows, coverage, checks):
    from editor_evidence import editor_mapping

    pending = []
    for key, row in rows.items():
        if "editor" not in targets(key, row):
            continue
        required = editor_mapping(key, coverage, EDITOR_AREAS)
        if (row.get("stageReviewRequired") or not required or any(
                name not in checks or checks[name]["specification"] != coverage["specification"] for name in required)):
            pending.append(key)
    return sorted(pending)


def editor_completion_blockers(rows, checks, coverage):
    from screen_inventory import inventory as screen_inventory
    from screen_progress import defect_regression_verified, read_defects

    projection = screen_inventory(accepted_editor=checks)
    screens = projection["screens"]
    blockers = [screen["id"] for screen in screens.values()
                if screen["applicability"] != "Not Applicable" and not screen["inventoryComplete"]]
    blockers.extend(f"studio/{surface['id']}" for surface in projection["surfaces"].values()
                    if surface["stoppedEditorApplicable"] and not surface["inventoryComplete"])
    for defect in read_defects(ROOT, rows, EDITOR_AREAS):
        screen = screens.get(defect["screen"])
        if screen and screen["applicability"] == "Not Applicable" and screen.get("applicationReason"):
            continue
        scoped = screen_editor_areas(defect["screen"], EDITOR_AREAS, coverage) if screen else ()
        if not defect_regression_verified(defect, checks.keys() & set(scoped)):
            blockers.append(f"defect/{defect['id']}")
    return sorted(blockers)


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


def verify_editor(area=None, *additional_areas, resume=False, plan=False, acceptance=False, screen=None):
    from delivery_receipts import Decisions
    from editor_areas import SCREEN_AUTHORED_AREAS
    from editor_evidence import authored_checkpoint

    requested = list(dict.fromkeys((area, *additional_areas))) if area else list(EDITOR_AREAS)
    selected = list(dict.fromkeys(resolve_editor_area(name, EDITOR_AREAS) for name in requested))
    unknown = sorted(set(selected) - EDITOR_AREAS.keys())
    if unknown:
        raise ValueError("Unregistered editor area(s): " + ", ".join(unknown))
    if screen is not None and tuple(selected) != screen_batch_areas(screen):
        raise ValueError(f"Use the complete registered editor area scope for {screen}.")
    full_editor = area is None
    if full_editor and not plan:
        delivery, _, _ = delivery_state()
        if delivery.active:
            print(f"Full editor inventory reconciliation follows embedded Play verification for every screen. "
                  f"Continue the active screen {delivery.active}.")
            return 1
    # Reconciliation must preserve the exact shared-area receipts already bound
    # to completed screens. Only missing current journeys need an execution.
    resume = resume or full_editor
    screen_run = screen is not None and acceptance
    feedback_run = area is not None and not acceptance
    editor_only = screen_run or feedback_run
    built = current(editor_only)
    if not built and not plan:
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
    candidate = verification_identity("editor")
    formal = latest_editor_report().get("focusedChecks", {})
    feedback = latest_editor_feedback_report().get("focusedChecks", {})
    latest = latest_attempts(formal, feedback) if feedback_run else formal
    reuse_candidate = candidate if acceptance else None
    if plan and (not built or not any(eligible_editor_receipt(latest.get(name), EDITOR_AREAS[name][0], reuse_candidate,
                                                             specification) for name in selected)):
        print("Host checks deferred to execution. " + ("Build the current renderer before running."
              if not built else "No selected receipt qualifies for reuse."))
        dependencies = {}
    else:
        dependencies = editor_dependencies()
    requested_receipts = {name: latest.get(name) for name in selected}
    matches = (accepted_editor_checks(requested_receipts, reuse_candidate, specification, dependencies) if feedback_run else
               formal_editor_checks(requested_receipts, feedback, reuse_candidate, specification, dependencies))
    pending = [name for name in selected if not resume or name not in matches]
    print("Candidate", candidate)
    print("Matching receipts", {name: matches[name]["candidate"] for name in selected if name in matches})
    print("Scheduled", pending, flush=True)
    if plan:
        return 0
    if screen_run:
        from editor_evidence import screen_editor_acceptance
        from screen_inventory import inventory as screen_inventory
        from screen_progress import read_defects

        delivery, _, _ = delivery_state()
        if screen != delivery.active and (pending or delivery.get("play", screen)["status"] != "Verified"):
            print(f"Formal stopped-editor acceptance is deferred for {screen}. Active screen: {delivery.active or 'none'}.")
            return 1
        decisions = Decisions(ROOT, STATE)
        defects = read_defects(ROOT, rows, EDITOR_AREAS)

        def screen_context(candidate, exact, specification):
            projection = screen_inventory(screen, accepted_editor=exact)
            snapshot = dict(root=ROOT, state=STATE, rows=rows, coverage=coverage, exact=exact,
                            candidate=candidate, specification=specification)
            return projection, EDITOR_AREAS, snapshot, defects

        if not pending and screen_editor_acceptance(*screen_context(candidate, matches, specification))["status"] == "Verified":
            # Revalidate all input identities again below even on a no-op run.
            screen_attempt = None
        else:
            screen_attempt = decisions.begin("editor", screen)

        def finish_screen(candidate, exact, specification, failed=False):
            from editor_evidence import editor_assessment

            context = screen_context(candidate, exact, specification)
            if screen_attempt is None:
                return screen_editor_acceptance(*context)
            result = editor_assessment(*context)
            decisions.write(dict(screen_attempt, status="Verified" if result["status"] == "Ready" else "Failed" if failed else "Incomplete",
                                 candidate=candidate, specification=specification, inputs=result["inputs"],
                                 host="stopped Windows Studio", gameplaySessionsStarted=0 if result["status"] == "Ready" else None,
                                 requirements=list(result["requirements"]), areaProofs=result["areaProofs"],
                                 artifacts=result["artifacts"], authored=result["authored"], blockers=result["blockers"]))
            return screen_editor_acceptance(*context)
    if not pending:
        final_candidate = verification_identity("editor")
        if not current(editor_only):
            return 1
        final_specification, final_dependencies = digest(spec), editor_dependencies()
        confirmed = (accepted_editor_checks(latest_editor_checks(True), None, final_specification, final_dependencies)
                     if feedback_run else formal_editor_checks(latest_editor_checks(), feedback,
                                                               final_candidate, final_specification, final_dependencies))
        if screen_run:
            outcome = finish_screen(final_candidate, confirmed, final_specification)
            print(f"{screen} editor acceptance {outcome['status']}.", *outcome["blockers"], sep="\n")
            return 0 if outcome["status"] == "Verified" else 1
        if full_editor:
            pending_requirements = pending_editor_requirements(rows, coverage, confirmed)
            remaining = product_editor_requirements(dict(pendingRequirements=pending_requirements, coverage=coverage),
                                                     delivery.editors)
            blocked = editor_completion_blockers(rows, confirmed, coverage)
            return int(bool(remaining or blocked or EDITOR_AREAS.keys() - confirmed.keys()))
        return 0 if all(name in confirmed for name in selected) else 1
    run_dir = ROOT / "out/test-runs/editor-only" / uuid.uuid4().hex
    run_dir.mkdir(parents=True)
    index = evidence_path(STATE, "editor-feedback.json" if feedback_run else "editor-acceptance.json")
    scope = ("focused-feedback" if feedback_run else
             "full-editor" if not area else selected[0] if len(selected) == 1 else "editor-areas")
    report = dict(scope=scope, baseline=BASELINE, candidate=candidate, specification=specification, planned=pending,
                  checks={}, focusedChecks={**feedback, **latest} if feedback_run else latest,
                  editorAcceptance="Not evaluated" if feedback_run else "Incomplete",
                  build=json.loads((STATE / "studio-build.json").read_bytes()))
    if screen is not None:
        report["screen"] = screen
    inputs = dependencies
    sampled_candidate = candidate
    changed_during_check = set()
    for name in pending:
        script, requirements = EDITOR_AREAS[name]
        area_candidate = verification_identity("editor")
        if not current(editor_only) or digest(spec) != specification:
            break
        if area_candidate != sampled_candidate:
            inputs = editor_dependencies()
        directory = run_dir / name
        directory.mkdir()
        output = directory / (name + ".json")
        attempt = 1 + max(attempt_number(formal.get(name)), attempt_number(feedback.get(name)))
        receipt = dict(outcome="Running", baseline=BASELINE, verificationMode="feedback" if feedback_run else "acceptance",
                       attempt=attempt, candidate=area_candidate, specification=specification,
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
        if acceptance and name == "main-menu-selection-transforms":
            invocation.append("--require-native-cursor")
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
        checkpoint_screen = next((id_ for id_, area in SCREEN_AUTHORED_AREAS.items() if area == name), None)
        if checkpoint_screen and "authored" in observed:
            installation = json.loads((STATE / "installation.json").read_bytes())["sha256"]
            receipt.update(authored=authored_checkpoint(output, observed, checkpoint_screen, installation),
                           authoredScreen=checkpoint_screen, installation=installation)
            if receipt["authored"] is None:
                runner_error = receipt["runnerError"] = "EDITOR_AUTHORED_CHECKPOINT_INVALID"
        passed = (not runner_error and sha256 and exit_code == 0
                  and stopped_observation_passed(observed) and player_before == player_after)
        inputs = editor_dependencies()
        sampled_candidate = verification_identity("editor")
        if receipt["dependencies"] != inputs[name] or not current(editor_only) or digest(spec) != specification:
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
    final_candidate = verification_identity("editor")
    final_dependencies = editor_dependencies() if final_candidate != sampled_candidate else inputs
    final_specification = digest(spec)
    report["changedAreaDependencies"] = sorted(changed_during_check | {
        name for name in selected if latest.get(name, {}).get("dependencies") != final_dependencies[name]})
    ready = len(report["checks"]) == len(pending) and final_specification == specification and current(editor_only)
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
    accepted = formal_editor_checks(latest, feedback, final_candidate, final_specification, final_dependencies)
    if screen_run:
        outcome = finish_screen(final_candidate, accepted if ready else {}, final_specification,
                                failed=any(check["outcome"] == "Failed" for check in report["checks"].values()))
        report.update(finalCandidate=final_candidate, editorAcceptance=outcome["status"], screenBlockers=outcome["blockers"],
                      gameplayStayedStopped=stopped_through_batch(report["checks"]))
        save(run_dir / "report.json", report)
        save(index, report)
        print(f"{screen} editor acceptance {outcome['status']}. Report {run_dir / 'report.json'}", *outcome["blockers"], sep="\n")
        return 0 if outcome["status"] == "Verified" else 1
    missing = sorted(EDITOR_AREAS.keys() - accepted.keys())
    remaining = pending_editor_requirements(rows, coverage, accepted)
    if full_editor:
        remaining = sorted(product_editor_requirements(dict(pendingRequirements=remaining, coverage=coverage), delivery.editors))
    all_checks_pass = ready and not missing and not remaining and current()
    screen_blockers = editor_completion_blockers(rows, accepted, coverage) if all_checks_pass else []
    complete = all_checks_pass and not screen_blockers
    report.update(finalCandidate=final_candidate, missingEditorAreas=missing,
                  pendingRequirements=remaining, pendingScreenObligations=screen_blockers,
                  editorAcceptance="Passed" if complete else "Incomplete",
                  gameplayStayedStopped=stopped_through_batch(report["checks"]))
    save(run_dir / "report.json", report)
    save(index, report)
    print(f"Editor acceptance {report['editorAcceptance']}. Report {run_dir / 'report.json'}")
    return 0 if complete or (area and ready and all(name in accepted for name in selected)) else 1


def current_editor_problems(latest, specification, dependencies):
    problems = {}
    for area, (script, _) in EDITOR_AREAS.items():
        receipt = latest.get(area)
        if not isinstance(receipt, dict) or receipt.get("outcome") not in ("Failed", "Running"):
            continue
        if (receipt.get("baseline") != BASELINE or not dependencies.get(area) or receipt.get("dependencies") != dependencies[area]
                or receipt.get("specification") != specification or receipt.get("script") != script
                or not isinstance(receipt.get("evidence"), str)):
            continue
        path = Path(receipt["evidence"])
        directory = path.parent.parent if path.parent.name == area else path.parent
        original = inspect_attempt(ROOT, directory, area, expected_receipt=receipt)
        if original["status"] == "FAIL" or any(f["id"] == "EDITOR.UNFINISHED" for f in original["findings"]):
            problems[area] = receipt["outcome"]
    return problems


def requirement_progress(rows, coverage, latest, development, exact, problems, screen_bindings=()):
    """Separate declared implementation, partial witnesses and stage acceptance."""
    bindings = defaultdict(Counter)
    binding_stages = defaultdict(lambda: defaultdict(Counter))
    for binding in screen_bindings:
        key = binding.get("requirement") or "A/field/" + binding["field"]
        bindings[key][binding.get("editorImplementation", "Not assessed")] += 1
        for dimension in ("editorVerification", "runtimeIntegration", "runtimeVerification"):
            binding_stages[key][dimension][binding.get(dimension, "Not assessed")] += 1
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
            implementation = "Owner obligations open"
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
                a in exact and a in areas and exact[a]["specification"] == mapping.get("assertions") for a in mapping["requiredAreas"]):
            status = "Formal areas verified"
        elif any(a in development for a in areas):
            status = "Partially verified"
        else:
            status = "Unverified"
        records[key] = dict(implementation=implementation, screenBindings=dict(counts),
                            bindingInventory=binding_stages[key], targets=hosts, editorVerification=status, mappedAreas=areas,
                            exactAreas=[a for a in areas if a in exact],
                            blocked=prior.get("blocker"), stageVerification={
                                host: (status if host == "editor" else "Unverified") for host in hosts})
    return records


def editor_snapshot(screen_bindings=()):
    rows = discover((ROOT / "Prompt.md").read_text(encoding="utf-8-sig").splitlines())
    coverage = json.loads((ROOT / "docs/coverage.json").read_bytes())
    candidate = verification_identity("editor")
    spec = digest(ROOT / "Prompt.md")
    latest = latest_editor_checks(True)
    formal_checks = latest_editor_report().get("focusedChecks", {})
    dependencies, environment_error = {}, None
    try:
        if (latest or formal_checks) and current(True):
            dependencies = editor_dependencies()
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        environment_error = str(error)
    valid = accepted_editor_checks(latest, None, spec, dependencies)
    problems = current_editor_problems(latest, spec, dependencies)
    exact = formal_editor_checks(formal_checks, latest_editor_feedback_report().get("focusedChecks", {}),
                                 candidate, spec, dependencies)
    outcomes = {}
    for name, receipt in latest.items():
        if name in valid:
            outcomes[name] = "PASS"
        elif name in problems:
            outcomes[name] = "FAIL" if problems[name] == "Failed" else "IN PROGRESS"
        elif isinstance(receipt, dict) and receipt.get("baseline") == BASELINE and receipt.get("outcome") == "Invalidated":
            outcomes[name] = "INVALIDATED"
        elif environment_error:
            outcomes[name] = "BLOCKED"
        else:
            outcomes[name] = "STALE"
    return dict(baseline=BASELINE, candidate=candidate, specification=spec, root=ROOT, state=STATE, rows=rows,
                coverage=coverage, problems=problems, latest=latest, development=valid, exact=exact,
                outcomes=outcomes, environmentError=environment_error,
                requirements=requirement_progress(rows, coverage, latest, valid, exact, problems, screen_bindings),
                pendingRequirements=set(pending_editor_requirements(rows, coverage, exact)))


def editor_status(requirement=None):
    if requirement:
        delivery, _, _ = delivery_state()
        snapshot = delivery.snapshot
        progress, rows = snapshot["requirements"], snapshot["rows"]
        if requirement not in progress:
            raise SystemExit("Unknown requirement " + requirement)
        record = progress[requirement]
        record["stageVerification"] = stage_progress(requirement, rows[requirement], delivery, record)
        print(json.dumps(dict(record, source=rows[requirement]["source"],
                              sameObligationAs=rows[requirement].get("sameObligationAs")), indent=2))
    else:
        snapshot = editor_snapshot()
        progress, rows = snapshot["requirements"], snapshot["rows"]
        print(json.dumps(dict(baseline=BASELINE, candidate=snapshot["candidate"], requirements=len(rows),
                              registeredAreas=len(EDITOR_AREAS), reusableAreas=len(snapshot["development"]),
                              exactAreas=len(snapshot["exact"]), outstandingEditorRequirements=len(snapshot["pendingRequirements"]),
                              editorVerification=Counter(r["editorVerification"] for r in progress.values())), indent=2))


def stage_progress(key, row, delivery, record):
    canonical = row.get("sameObligationAs", key)
    by_host = {}
    for host in targets(key, row):
        if host in {"editor", "design"}:
            scopes = {name: editor["status"] for name, editor in delivery.editors.items()
                      if any(item["original"] == key for item in editor.get("requirements", {}).values())}
            by_host[host] = dict(status=record["editorVerification"], screens=scopes)
            continue
        gate = "B" if host == "webZip" else "A"
        possible_stages = {"B"} if gate == "B" else {"A", "play"}
        scopes = {screen or "product": delivery.get(stage, screen)["status"]
                  for (stage, screen), obligations in delivery.scopes.items() if stage in possible_stages
                  and any(value["requirement"] == canonical and value["host"] == host for value in obligations.values())}
        status = ("Deferred" if gate == "B" and delivery.get("A")["status"] != "Verified" else
                  "Verified" if scopes and all(value == "Verified" for value in scopes.values()) else "Incomplete")
        by_host[host] = dict(status=status, scopes=scopes)
    return by_host


def screen_batch_areas(screen):
    coverage = json.loads((ROOT / "docs/coverage.json").read_bytes())
    areas = screen_editor_areas(screen, EDITOR_AREAS, coverage)
    if areas:
        return areas
    from screen_inventory import inventory as screen_inventory

    screen_inventory(screen)
    raise ValueError(f"No focused stopped-editor areas are registered for {screen}.")


def delivery_state():
    from delivery_receipts import Decisions, fingerprint
    from delivery_scope import Delivery
    from editor_evidence import screen_editor_acceptance
    from product_gate import HostChecks
    from screen_inventory import inventory as screen_inventory
    from screen_progress import read_defects
    from service_checks import unregistered_tests

    snapshot = editor_snapshot()
    projection = screen_inventory(accepted_editor=snapshot["exact"])
    defects = read_defects(ROOT, snapshot["rows"], EDITOR_AREAS)
    editors = {screen: screen_editor_acceptance(entry, EDITOR_AREAS, snapshot, defects)
               for screen, entry in projection["screens"].items() if entry.get("applicability") != "Not Applicable"
               or not entry.get("applicationReason")}
    shared_blockers = []
    pending = product_editor_requirements(snapshot, editors)
    if pending:
        shared_blockers.append(f"Complete {len(pending)} original editor requirement mappings and receipts.")
    pending_areas = EDITOR_AREAS.keys() - snapshot["exact"].keys()
    if pending_areas:
        shared_blockers.append(f"Complete {len(pending_areas)} outstanding stopped-editor areas.")
    unreviewed = [item["id"] for item in projection["surfaces"].values()
                  if item["stoppedEditorApplicable"] and not item["inventoryComplete"]]
    if unreviewed:
        shared_blockers.append("Finish applicability review for shared Studio surfaces: " + ", ".join(unreviewed))
    snapshot["sharedEditor"] = dict(blockers=shared_blockers, identity=None if shared_blockers else
                                   fingerprint(snapshot["exact"]))
    gate_snapshot = dict(snapshot, candidate=verification_identity(), browserCandidate=verification_identity("B"))
    delivery = Delivery(projection, gate_snapshot, editors, Decisions(ROOT, STATE), HostChecks(), current(),
                        unregistered_tests(ROOT))
    return delivery, projection, defects


def product_editor_requirements(snapshot, editors):
    pending = set(snapshot["pendingRequirements"])
    for key in snapshot["pendingRequirements"]:
        declarations = snapshot["coverage"]["requirements"].get(key, {}).get("editorAcceptance", {})
        if declarations.get("scope") != "screen" or not declarations.get("scopeReview"):
            continue
        consumers = {name for name, editor in editors.items()
                     if key in editor.get("originalRequirements", ())}
        if (consumers and consumers == declarations.get("screens", {}).keys()
                and all(editors[name]["status"] == "Verified" for name in consumers)):
            pending.remove(key)
    return pending


def gate_progress(delivery):
    return {gate: delivery.get(gate)["status"] for gate in ("A", "B")} | {"final": delivery.final["status"]}


def development_status(screen=None, *, next_only=False):
    from screen_progress import master_record, next_action, screen_record

    delivery, projection, defects = delivery_state()
    snapshot = delivery.snapshot
    if screen:
        if screen not in projection["screens"]:
            raise ValueError(f"Unknown source screen {screen}")
        screen_bindings = projection["screens"][screen].get("bindings", ())
        snapshot["requirements"] = requirement_progress(snapshot["rows"], snapshot["coverage"], snapshot["latest"],
                                                       snapshot["development"], snapshot["exact"],
                                                       snapshot["problems"], screen_bindings)
        result = screen_record(projection["screens"][screen], EDITOR_AREAS, snapshot, defects, detailed=True,
                               delivery=delivery)
    else:
        result = master_record(projection, EDITOR_AREAS, snapshot, defects, gate_progress(delivery), delivery=delivery)
        if next_only:
            result = next_action(result, projection, snapshot["outcomes"], delivery=delivery)
    print(json.dumps(result, indent=2))
    return 0


def authorize_gate(gate, screen, attempt):
    """Read-only prerequisite for standalone host runners and the future exporter."""
    delivery, projection, _ = delivery_state()
    check_screen(projection, delivery, screen)
    blockers = delivery.execution_blockers(gate, screen) if screen is not None or gate == "A" else (
        [] if delivery.get("A")["status"] == "Verified" else ["Current whole-product Gate A is required."])
    if attempt:
        contract = delivery.contracts[gate, screen]
        running = delivery.decisions.read(gate, screen)
        if (running.get("status") != "In Progress" or running.get("attempt") != attempt
                or running.get("contract") != contract["identity"]):
            blockers.append("No current verifier attempt authorizes this host operation.")
        if gate == "B":
            blockers = delivery.execution_blockers(gate, screen) + blockers
    elif gate in {"A", "play"}:
        command = f"--embedded-play --screen {screen}" if gate == "play" else "--gate A"
        blockers.append(f"Start an attempt with python tools/studio.py verify {command}.")
    report = dict(gate=gate, screen=screen, status="Blocked" if blockers else "Ready", blockers=blockers)
    if not blockers and gate == "play":
        report["authored"] = delivery.editors[screen]["authored"]
    print(json.dumps(report))
    return int(bool(blockers))


def check_screen(projection, delivery, screen):
    if screen is not None and screen not in delivery.editors:
        if screen in projection["screens"]:
            raise ValueError(f"{screen} is outside the supported delivery scope.")
        raise ValueError(f"Unknown source screen {screen}.")


def verify(gate, fresh=False, screen=None):
    """Evaluate and record formal decisions without promoting feedback or history."""
    from delivery_scope import VERIFIED

    if (gate not in {"play", "A", "B", "final"} or (gate in {"A", "final"} and screen is not None)
            or (gate == "play" and screen is None)):
        raise ValueError("A valid gate and scope are required")
    delivery, projection, _ = delivery_state()
    check_screen(projection, delivery, screen)
    if gate == "final":
        return verify_final(delivery, fresh)
    if delivery.get(gate, screen)["status"] == VERIFIED and not fresh:
        print(f"{stage_label(gate, screen)} Verified. Reused current formal evidence.")
        return 0
    return verify_product(delivery, gate, screen)


def verify_final(delivery, fresh):
    from delivery_receipts import file_proof, retained

    if delivery.final["status"] == "Verified" and not fresh:
        print("Final product acceptance Verified. Reused current formal evidence.")
        return 0
    attempt = delivery.decisions.begin("final")
    if delivery.final["blockers"]:
        delivery.decisions.write(dict(attempt, status="Incomplete", blockers=delivery.final["blockers"]))
        print("Final product acceptance Incomplete. " + " ".join(delivery.final["blockers"]))
        return 1
    proofs = [file_proof(ROOT, delivery.decisions.attempt_path(delivery.get(gate)["attempt"])) for gate in ("A", "B")]
    if not retained(ROOT, proofs):
        delivery.decisions.write(dict(attempt, status="Stale"))
        return 1
    delivery.decisions.write(dict(attempt, status="Verified", evidence=proofs,
                                  prerequisites=delivery.final["prerequisites"], release=delivery.get("B")["release"]))
    print("Final product acceptance Verified. Both whole-product gates are current.")
    return 0


def stage_label(gate, screen):
    return f"{screen} embedded Play verification" if gate == "play" else f"{screen or 'Whole-product'} Gate {gate}"


def verify_product(delivery, gate, screen):
    decision = delivery.get(gate, screen)
    blockers = list(delivery.execution_blockers(gate, screen))
    if not blockers and (reason := delivery.handlers.readiness(gate, screen, delivery)):
        blockers.append(reason)
    label = stage_label(gate, screen)
    if blockers:
        status = "Deferred" if decision["status"] == "Deferred" else "Blocked"
        print(f"{label} {status}.\n" + "\n".join(blockers))
        return 1

    contract = delivery.contracts[gate, screen]
    attempt = delivery.decisions.begin(gate, screen)
    attempt.update(contract=contract["identity"], prerequisites=contract["inputs"])
    delivery.decisions.write(attempt)
    try:
        result = delivery.handlers.run(gate, screen, attempt["attempt"], delivery)
        attempt["result"] = result
        current_delivery, _, _ = delivery_state()
        latest_contract = current_delivery.contracts[gate, screen]
        if latest_contract["identity"] != contract["identity"] or current_delivery.execution_blockers(gate, screen):
            status = "Stale"
            error = "The current inputs or prerequisites changed during verification."
        else:
            if result.get("status") in {"Blocked", "Failed"}:
                status = result["status"]
                error = result.get("error") or "The registered host journey did not pass."
            elif contract["blockers"]:
                status, error = "Incomplete", " ".join(contract["blockers"])
            else:
                attempt["release"] = current_delivery.release(gate, screen, result)
                if current_delivery.validate(gate, screen, attempt):
                    status, error = "Verified", None
                    if screen is None:
                        shared_gate = "shared" + gate
                        shared = delivery.decisions.begin(shared_gate)
                        delivery.decisions.write(dict(shared, status=status, parent=attempt["attempt"],
                                                      contract=attempt["contract"], observations=result["observations"],
                                                      evidence=result["evidence"]))
                        attempt["shared"] = delivery.decisions.read(shared_gate)["identity"]
                else:
                    status, error = "Failed", "Mandatory observations or compatible retained evidence are missing."
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        status, error = "Blocked", str(error)
    delivery.decisions.write(dict(attempt, status=status, error=error))
    print(f"{label} {status}." + (f" {error}" if error else ""))
    return int(status != "Verified")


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
        "image-size-limits": ("main-menu-image-geometry", "--size-limits"),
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
    inventory_args = sub.add_parser("inventory", help="Record the installation or inspect source screens")
    inventory_scope = inventory_args.add_mutually_exclusive_group()
    inventory_scope.add_argument("--screens", action="store_true")
    inventory_scope.add_argument("--screen", metavar="SCREEN_ID")
    sub.add_parser("build")
    sub.add_parser("doctor", help="Read-only checks of host, dependencies and build prerequisites").add_argument(
        "--json", action="store_true", help="Print the structured environment report")
    checks = sub.add_parser("check", help="Run registered service and verifier tests")
    checks.add_argument("--suite", choices=[s.name for s in SUITES], action="append", default=[],
                        help="Limit execution to this suite (repeatable)")
    checks.add_argument("--list", action="store_true", help="Show selected suites and check discovery without execution")
    checks.add_argument("--json", action="store_true", help="Print the structured suite report")
    status_args = sub.add_parser("status", help="Inspect a requirement, screen or master development progress")
    status_scope = status_args.add_mutually_exclusive_group()
    status_scope.add_argument("--screens", action="store_true")
    status_scope.add_argument("--screen", metavar="SCREEN_ID")
    status_scope.add_argument("requirement", nargs="?")
    sub.add_parser("next", help="Show the first unresolved screen obligation")
    verify_args=sub.add_parser("verify")
    verify_mode=verify_args.add_mutually_exclusive_group(required=True)
    verify_mode.add_argument("--gate", choices=["A", "B", "final"])
    verify_mode.add_argument("--embedded-play", action="store_true", help="Verify the selected screen in embedded Play.")
    verify_args.add_argument("--screen", metavar="SCREEN_ID")
    verify_mode.add_argument("--editor-only", action="store_true",
                             help="Use only the real Windows editor checks and report gameplay starts.")
    verify_args.add_argument("--editor-area", action="append", metavar="AREA",
                             help="Run a focused editor area. Repeat to check several areas in one report.")
    verify_args.add_argument("--fresh", action="store_true", help="Record a new formal attempt for the selected gate and scope.")
    prerequisite_args = sub.add_parser("gate-prerequisite", help="Read-only host-runner and Web ZIP prerequisite")
    prerequisite_mode = prerequisite_args.add_mutually_exclusive_group(required=True)
    prerequisite_mode.add_argument("--gate", choices=["A", "B"])
    prerequisite_mode.add_argument("--embedded-play", action="store_true")
    prerequisite_args.add_argument("--screen", metavar="SCREEN_ID")
    prerequisite_args.add_argument("--attempt")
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
        if args.screens or args.screen:
            try:
                sys.exit(development_status(args.screen))
            except (KeyError, ValueError) as error:
                parser.error(str(error))
        sys.exit(editor_status(args.requirement))
    if args.command == "next":
        sys.exit(development_status(next_only=True))
    if args.command == "gate-prerequisite":
        if args.embedded_play and not args.screen:
            parser.error("--embedded-play requires --screen")
        if args.screen and not args.embedded_play and args.gate != "B":
            parser.error("--screen requires --embedded-play or --gate B")
        try:
            sys.exit(authorize_gate("play" if args.embedded_play else args.gate, args.screen, args.attempt))
        except (OSError, KeyError, TypeError, ValueError) as error:
            parser.error(str(error))
    if args.command == "verify":
        if args.embedded_play and not args.screen:
            parser.error("--embedded-play requires --screen")
        if args.screen and not args.embedded_play and args.gate != "B":
            parser.error("--screen requires --embedded-play or --gate B")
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
        try:
            with desktop_owner():
                sys.exit(verify("play" if args.embedded_play else args.gate, args.fresh, args.screen))
        except (OSError, KeyError, TypeError, ValueError) as error:
            parser.error(str(error))
    if args.command == "inventory":
        if args.screens or args.screen:
            from screen_inventory import inventory as screen_inventory

            try:
                print(json.dumps(screen_inventory(args.screen), indent=2))
            except (KeyError, ValueError) as error:
                parser.error(str(error))
            sys.exit(0)
        current = inventory(ROOT / "game-data")
        path = STATE / "installation.json"
        if path.exists():
            if json.loads(path.read_text())["entries"] != current["entries"]:
                sys.exit("Protected installation differs from baseline. Review changes before replacing it.")
        save(path, current)
        print(current["sha256"])
    else:
        sys.exit(subprocess.call([sys.executable, ROOT / "tools/build.py"]))
