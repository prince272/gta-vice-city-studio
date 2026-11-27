"""Derive development progress from screen inventory, mappings and validated receipts."""
from collections import Counter
import json

from editor_areas import CATALOGUE_REGRESSIONS, screen_editor_areas


def read_defects(root, rows, areas):
    defects = json.loads((root / "docs/defects.json").read_bytes())["defects"]
    ids = set()
    for defect in defects:
        identity = defect["id"]
        if identity in ids:
            raise ValueError(f"Duplicate defect {identity}")
        ids.add(identity)
        if not defect["requirements"] or set(defect["requirements"]) - rows.keys():
            raise ValueError(f"Unknown or missing original requirements in defect {identity}")
        if defect["regressionArea"] not in areas:
            raise ValueError(f"Unregistered regression area in defect {identity}")
        if defect["severity"] not in ("Critical", "High", "Medium", "Low"):
            raise ValueError(f"Invalid severity in defect {identity}")
    return sorted(defects, key=lambda defect: (defect["priority"], defect["id"]))


def defect_regression_verified(defect, formal_areas):
    """Require a completed correction and current formal proof in the defect's screen scope."""
    return defect.get("implementation") == "COMPLETE" and defect["regressionArea"] in formal_areas


def defect_record(defect, outcomes, *, verified):
    verification = "VERIFIED" if verified else "NOT VERIFIED"
    if not verified and outcomes.get(defect["regressionArea"]) == "PASS":
        verification = "PARTIALLY VERIFIED"
    return dict(defect, verification=verification)


def area_case(area, screen, registry, snapshot):
    path, mappings = registry[area]
    execution = snapshot["outcomes"].get(area, "NOT RUN")
    receipt = snapshot["latest"].get(area, {})
    return dict(id=f"editor/{area}", area=area, screen=screen, category="Windows stopped editor",
                requirements=["A/" + requirement for requirement in mappings],
                preparation="PREPARED" if (snapshot["root"] / path).is_file() else "NOT PLANNED",
                execution=execution, testFile=path,
                verification="EDITOR VERIFIED" if area in snapshot["exact"] else
                {"PASS": "PARTIALLY VERIFIED", "FAIL": "FAILED", "STALE": "STALE",
                 "INVALIDATED": "STALE", "BLOCKED": "BLOCKED"}.get(execution, "NOT VERIFIED"),
                candidate=receipt.get("candidate"), build=receipt.get("build"),
                inputs=receipt.get("dependencies"), specification=receipt.get("specification"),
                elapsedSeconds=receipt.get("seconds"), evidence=receipt.get("evidence"),
                gameplaySessionsStarted=receipt.get("gameplaySessionsStarted"))


def proportion(passed, total):
    return dict(count=passed, total=total, percent=round(100 * passed / total, 2) if total else None)


def test_metrics(tests):
    executions = Counter(test["execution"] for test in tests)
    passed = executions["PASS"]
    executed = passed + executions["FAIL"]
    return dict(counts=dict(executions),
                preparation=proportion(sum(test["preparation"] == "PREPARED" for test in tests), len(tests)),
                execution=proportion(executed, len(tests)), passRate=proportion(passed, executed),
                mandatorySuccess=proportion(passed, len(tests)))


def binding_record(binding, exact_evidence=()):
    journey = binding.get("editorJourney", {})
    status = binding.get("editorImplementation")
    verified = journey.get("verified", [])
    pending = journey.get("pending", [])
    observed = binding.get("validatedDevelopmentEvidence", False)
    receipts = journey.get("receipts", [])
    passed = observed and not pending and binding.get("editorVerification") == "Passed"
    exact = bool(passed and receipts and all(
        (receipt.get("path"), receipt.get("candidate"), receipt.get("sha256")) in exact_evidence for receipt in receipts))
    implementation = {"Implemented": "COMPLETE" if passed else "IMPLEMENTATION PRESENT — UNVERIFIED",
                      "Open": "PENDING"}.get(status, "NOT ASSESSED")
    return dict(binding, id=":".join(str(binding.get(part, "")) for part in ("owner", "field", "state", "scope")),
                implementationStatus=implementation,
                originalRequirement=binding.get("requirement") or "A/field/" + binding["field"],
                testPreparation="PARTIALLY PREPARED" if journey.get("testCases") or observed else "NOT PLANNED",
                testExecution="PASS" if passed else "NOT RUN",
                verificationStatus="EDITOR VERIFIED" if exact else "PARTIALLY VERIFIED" if observed else "NOT VERIFIED",
                editorObligations=dict(observed=verified, pending=pending,
                                       optionsPending=journey.get("optionsPending", []),
                                       optionListingPending=journey.get("listingPending", [])))


def screen_record(screen, registry, snapshot, defects, detailed=False, *, delivery=None):
    identity = screen["id"]
    exact_evidence = {(receipt["evidence"], receipt["candidate"], receipt["sha256"])
                      for receipt in snapshot["exact"].values()}
    bindings = [binding_record(binding, exact_evidence) for binding in screen.get("bindings", [])]
    if len({binding["id"] for binding in bindings}) != len(bindings):
        raise ValueError(f"Duplicate owner/property/state/scope binding on {identity}")
    scoped = screen_editor_areas(identity, registry, snapshot.get("coverage"))
    tests = [area_case(area, identity, registry, snapshot) for area in scoped]
    unknown = sorted({binding["originalRequirement"] for binding in bindings} - snapshot["rows"].keys())
    requirements = sorted({item for case in tests for item in case["requirements"]}
                          | {binding["originalRequirement"] for binding in bindings})
    pending_requirements = sorted(set(requirements) & snapshot["pendingRequirements"])
    applicable = screen.get("applicability") != "Not Applicable" or not screen.get("applicationReason")
    formal = delivery.editors.get(identity) if delivery is not None else None
    formal_areas = formal["areaProofs"] if formal is not None else snapshot["exact"].keys() & set(scoped)
    local_defects = [defect_record(defect, snapshot["outcomes"], verified=False) for defect in defects
                     if defect["screen"] == identity and not defect_regression_verified(defect, formal_areas)]
    implementation = Counter(binding["implementationStatus"] for binding in bindings)
    # Actual receipts may prove a subset while owner contracts, test obligations,
    # applicability and formal screen completion are still being reviewed.
    blockers = []
    if applicable:
        if not screen.get("inventoryComplete"):
            blockers.append("Finish the owner and requirement applicability review.")
        if unknown:
            blockers.append("Resolve property bindings without an original requirement mapping.")
        if pending_requirements:
            blockers.append("Close the original editor requirement mappings and formal evidence gaps.")
        if not tests:
            blockers.append("Register focused stopped-editor tests for this screen.")
        if any(status != "COMPLETE" for status in implementation) or not bindings:
            blockers.append("Confirm the screen implementation obligations against the current controls.")
        if any(test["execution"] != "PASS" for test in tests):
            blockers.append("Run the outstanding real stopped-editor checks.")
        if any(test["verification"] != "EDITOR VERIFIED" for test in tests) or any(
                binding["verificationStatus"] != "EDITOR VERIFIED" for binding in bindings):
            blockers.append("Finish candidate-bound owner and screen acceptance.")
    if local_defects:
        blockers.append("Reproduce and verify the reported screen defects.")
    editor = ("NOT APPLICABLE" if not applicable else "EDITOR VERIFIED" if not blockers else "PARTIALLY VERIFIED" if any(
        test["execution"] == "PASS" for test in tests) else "NOT VERIFIED")
    result = dict(id=identity, name=screen["name"], order=screen.get("order"), kind=screen.get("kind"),
                  applicable=applicable, provisional=bool(blockers), owners=len(screen.get("owners", [])),
                  propertyBindings=len(bindings), implementation=dict(implementation),
                  features={category: len(entries) for category, entries in screen.get("features", {}).items()},
                  implementationCompletion=proportion(implementation["COMPLETE"], len(bindings)),
                  editorVerification=editor, runtimeVerification="NOT VERIFIED" if applicable else "NOT APPLICABLE",
                  testMetrics=test_metrics(tests), requirements=requirements, unmappedProperties=unknown,
                  pendingEditorRequirements=pending_requirements,
                  focusedAreas=list(scoped), catalogueRegressions=list(CATALOGUE_REGRESSIONS),
                  blockers=blockers, defects=[defect["id"] for defect in local_defects])
    if formal is not None:
        from delivery_scope import VERIFIED

        play = delivery.get("play", identity)
        b = delivery.get("B", identity)
        play_verified = play["status"] == VERIFIED
        result.update(editorVerification=formal["status"], runtimeVerification=play["status"],
                      embeddedPlayVerification=play["status"], screenGateB=b["status"],
                      embeddedPlayEligibility="Blocked" if delivery.execution_blockers("play", identity) else "Ready",
                      screenCycle=VERIFIED if play_verified else "Incomplete",
                      gateBEligibility="Ready" if delivery.get("A")["status"] == VERIFIED else "Deferred",
                      fullDelivery=VERIFIED if play_verified and b["status"] == VERIFIED else "Incomplete",
                      active=identity == delivery.active, blockers=formal["blockers"])
        if detailed:
            result.update(formalEditor=formal, embeddedPlay=play, browserAcceptance=b)
    elif delivery is not None:
        result.update(embeddedPlayVerification="Not Applicable", screenGateB="Not Applicable",
                      screenCycle="Not Applicable", fullDelivery="Not Applicable")
    if detailed:
        result.update(inventory=dict(screen, bindings=bindings), tests=tests, defectDetails=local_defects,
                      requirementProgress={key: snapshot["requirements"][key] for key in requirements
                                           if key in snapshot["requirements"]})
    return result


def master_record(inventory, registry, snapshot, defects, gates, *, delivery):
    screens = [screen_record(screen, registry, snapshot, defects, delivery=delivery)
               for screen in inventory["screens"].values()]
    screens.sort(key=lambda screen: (screen["order"] if screen["order"] is not None else float("inf"), screen["id"]))
    known = {screen["id"] for screen in screens}
    if unknown := {defect["screen"] for defect in defects} - known:
        raise ValueError("Defect records refer to undiscovered screens: " + ", ".join(sorted(unknown)))
    open_defects = {defect for screen in screens for defect in screen["defects"]}
    defect_status = [defect_record(defect, snapshot["outcomes"], verified=defect["id"] not in open_defects)
                     for defect in defects]
    applicable = [screen for screen in screens if screen["applicable"]]
    tests = [area_case(area, None, registry, snapshot) for area in registry]
    bindings = sum(screen["propertyBindings"] for screen in screens)
    return dict(baseline=snapshot["baseline"], candidate=snapshot["candidate"], activeScreen=delivery.active,
                provisional=not inventory.get("inventoryComplete") or any(screen["provisional"] for screen in screens),
                discoveredScreens=len(screens), applicableScreens=len(applicable),
                screenEditorVerification=proportion(sum(screen["editorVerification"] == "Verified"
                                                        for screen in applicable), len(applicable)),
                embeddedPlayVerification=proportion(sum(screen["embeddedPlayVerification"] == "Verified"
                                                       for screen in applicable), len(applicable)),
                screenFullDelivery=proportion(sum(screen["fullDelivery"] == "Verified" for screen in applicable),
                                               len(applicable)),
                propertyBindings=bindings, elementOwners=sum(screen["owners"] for screen in screens),
                applicableElementFamilies=len(inventory.get("families", [])),
                featureCounts={category: len(entries) for category, entries in inventory.get("features", {}).items()},
                implementationCompletion=proportion(sum(screen["implementation"].get("COMPLETE", 0)
                                                        for screen in screens), bindings),
                stoppedEditorTestMetrics=test_metrics(tests), registeredStoppedEditorTests=len(tests), requirements=len(snapshot["rows"]),
                studioSurfaces=inventory.get("surfaces", {}), inventoryCounts=inventory.get("counts", {}),
                defects=defect_status, gates=gates, screens=screens, environmentError=snapshot["environmentError"])


def next_action(master, inventory, outcomes, *, delivery):
    identity = master["activeScreen"]
    if identity is None:
        a, b = delivery.get("A"), delivery.get("B")
        if a["status"] != "Verified":
            return dict(activeScreen=None, stage="Whole-product Gate A", blockers=a["blockers"],
                        command="python tools/studio.py verify --gate A")
        if b["status"] != "Verified":
            screen = next((name for name in delivery.order if delivery.get("B", name)["status"] != "Verified"), None)
            decision = delivery.get("B", screen)
            readiness = delivery.handlers.readiness("B", screen, delivery)
            return dict(activeScreen=None, stage="Web ZIP implementation" if readiness else "Gate B",
                        browserScreen=screen, blockers=([readiness] if readiness else decision["blockers"]),
                        command=None if readiness else "python tools/studio.py verify --gate B" +
                        (f" --screen {screen}" if screen else ""))
        return dict(activeScreen=None, stage="Final product acceptance", status=delivery.final["status"],
                    command="python tools/studio.py verify --gate final" if delivery.final["status"] != "Verified" else None)
    screen = next(screen for screen in master["screens"] if screen["id"] == identity)
    formal = delivery.editors[identity]
    if formal["status"] == "Verified":
        play = delivery.get("play", identity)
        return dict(activeScreen=identity, name=screen["name"], stage="Embedded Play verification", status=play["status"],
                    blockers=play["blockers"], missingMappings=play["missingMappings"], unreviewed=play["unreviewed"],
                    command=f"python tools/studio.py verify --embedded-play --screen {identity}")
    pending_defects = [item for item in master["defects"] if item["id"] in screen["defects"]
                       and outcomes.get(item["regressionArea"]) != "PASS"]
    defect = min(pending_defects, key=lambda item: outcomes.get(item["regressionArea"]) != "FAIL", default=None)
    first_pending = next((record for binding in inventory["screens"][identity].get("bindings", [])
                          if (record := binding_record(binding))["implementationStatus"] != "COMPLETE"), None)
    command = f"python scripts/verify_editor_batch.py --screen {identity} --plan --feedback"
    focus = delivery.snapshot["coverage"].get("editorScope", {}).get("nextFeedback", {}).get(identity)
    if formal["status"] in {"Ready", "Stale", "Failed", "In Progress"} and not formal.get("bindingBlockers"):
        command = f"python scripts/verify_editor_batch.py --screen {identity} --plan --acceptance"
    elif focus in screen["focusedAreas"] and outcomes.get(focus) != "PASS" and (
            not defect or outcomes.get(defect["regressionArea"]) != "FAIL"):
        command = f"python scripts/verify_editor_batch.py --plan --areas {focus} --feedback"
    elif defect:
        command = f"python scripts/verify_editor_batch.py --areas {defect['regressionArea']} --feedback"
    return dict(activeScreen=identity, name=screen["name"], stage="Stopped editor", status=formal["status"],
                defect=defect, nextUnfinishedBinding=first_pending,
                blockers=screen["blockers"], command=command if screen["focusedAreas"] else None)
