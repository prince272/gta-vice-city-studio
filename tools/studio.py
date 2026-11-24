"""Entry point for inventory, source build and specification-derived gate verification."""
import argparse
import json
import os
import re
import subprocess
import sys
import uuid
from pathlib import Path

from installation import digest, inventory
from protected_inputs import player_state
from candidate import current,verification_identity
from engine_evidence import can_reuse, records, run_context, source_identity
from storage import ROOT, STATE, save

CASE = re.compile(r"^\|\s*(?:\*\*)?`?([A-Z][A-Z0-9]*(?:-[A-Z]+)*-\d+[A-Z]?)(?:\b|\s)")
FIELD = re.compile(r"^\| `([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9_-]+)+)`")

# Keep recorded evidence addressable when a specification label changes.
REQUIREMENT_SLUGS = {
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
        phase = re.match(r"^\| (\d+)\. ([^|]+) \|", line)
        if phase and "Required delivery" not in heading and number < 100:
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
    return rows


HEADING_TYPOGRAPHY_FIELDS = (
    "field/text.align", "field/text.wrapRule", "field/text.wrapLeftPath", "field/text.wrapCenter", "field/text.wrapRightPath",
    "field/text.charSpace", "field/text.proportional", "field/text.lineHeight", "field/text.lineSpace", "field/text.slant", "field/text.slantRefX", "field/text.slantRefY",
    "field/text.style", "field/text.weight", "field/text.background", "field/text.backgroundOnly", "field/text.backgroundColor",
    "field/text.shadowOffset", "field/text.shadowColor", "field/text.outlineWidth", "field/text.outlineColor",
)

EDITOR_AREAS = {
    "shared-caption-typography": ("tests/e2e/shared-caption-typography.mjs",
                                  ("case/SHARED-01", "case/SHARED-02", "case/SHARED-03", "case/ASSET-UX-01",
                                   "case/FONT-05", "field/core.shared", "field/text.face", "field/text.size")),
    "shared-image-design": ("tests/e2e/shared-image-design.mjs",
                            ("case/SHARED-01", "case/SHARED-02", "case/SHARED-03", "case/ASSET-UX-01",
                             "field/core.shared", "field/image.source", "case/PROP-UX-04", "case/PROP-UX-08")),
    "caption-translations": ("tests/e2e/caption-translations.mjs",
                             ("case/GXT-03", "case/ELTREE-03", "field/behavior.action", "field/behavior.trigger", "field/behavior.target")),
    "game-language": ("tests/e2e/game-language.mjs", ("case/GXT-01", "case/GXT-02", "field/game.language")),
    "studio-feedback": ("tests/e2e/studio-feedback.mjs", ("case/CONN-02", "case/CONN-09", "case/CAPTION-05")),
    "studio-tabs": ("tests/e2e/studio-tabs.mjs", ("case/TAB-01", "case/TAB-04", "case/TAB-06")),
    "main-menu-padding": ("tests/e2e/main-menu-padding.mjs",
                          ("field/layout.paddingLeft", "field/layout.paddingTop", "field/layout.paddingRight",
                           "field/layout.paddingBottom", "case/PROP-UX-03", "case/PROP-UX-04",
                           "case/PROP-UX-05", "case/PROP-UX-08")),
    "number-format": ("tests/e2e/number-format.mjs",
                      ("case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-10")),
    "canvas-wheel-controls": ("tests/e2e/canvas-wheel-verify.mjs", ("case/KBD-10", "case/KBD-11")),
    "main-menu-source": ("tests/e2e/main-menu-source.mjs", ("case/PROP-UX-01", "case/PROP-UX-06")),
    "main-menu-heading": ("tests/e2e/main-menu-heading.mjs", (
        "field/header.passX", "field/header.passY", "field/header.passColor", "field/text.size",
        "field/text.scaleX", "field/text.scaleY", "field/text.color", "field/text.face",
        "field/layout.placement", "field/layout.x", "field/layout.y", "field/layout.sizing", "field/layout.width", "field/layout.height",
        *(f"field/layout.padding{edge}" for edge in ("Left", "Top", "Right", "Bottom")),
        "case/RENDER-03", "case/FONT-03", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-heading-typography": ("tests/e2e/main-menu-heading-typography.mjs", HEADING_TYPOGRAPHY_FIELDS),
    "main-menu-heading-resource-typography": ("tests/e2e/main-menu-heading-typography.mjs", (
        *HEADING_TYPOGRAPHY_FIELDS, "field/text.key", "field/text.size", "field/text.scaleX", "field/text.scaleY")),
    "authored-caption-typography": ("tests/e2e/authored-caption-typography.mjs", (
        *HEADING_TYPOGRAPHY_FIELDS, "field/text.scaleY", "field/input.hitBounds")),
    "main-menu-resource-typography": ("tests/e2e/authored-caption-typography.mjs", (
        *HEADING_TYPOGRAPHY_FIELDS, "field/text.mode", "field/text.key", "field/text.scaleY", "field/input.hitBounds")),
    "authored-row-typography": ("tests/e2e/authored-caption-typography.mjs", (
        "field/text.mode", "field/text.align", "field/text.wrapRule", "field/text.wrapLeftPath", "field/text.wrapCenter",
        "field/text.wrapRightPath", "field/text.slant", "field/text.slantRefY", "field/text.background", "field/text.outlineWidth",
        "field/input.hitBounds")),
    "main-menu-text": ("tests/e2e/main-menu-text.mjs",
                       ("field/text.mode", "field/text.literal", "field/text.key", "field/text.formatted",
                        "field/text.fallback", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-font-size": ("tests/e2e/main-menu-font-size.mjs",
                            ("field/text.size", "case/FONT-03", "case/FONT-05", "case/PROP-UX-03",
                             "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-font-family": ("tests/e2e/main-menu-font-family.mjs",
                              ("field/text.face", "case/FONT-01", "case/FONT-03", "case/FONT-05", "case/FONT-06", "case/PROP-UX-04",
                               "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-state-typography": ("tests/e2e/main-menu-state-typography.mjs",
                                   ("field/text.face", "field/text.size", "case/FONT-03", "case/FONT-05", "case/FONT-06",
                                    "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "design-text-density": ("tests/e2e/design-text-density.mjs", ("case/FONT-06",)),
    "studio-font-recovery": ("tests/e2e/studio-font-recovery.mjs", ("case/FONT-01", "case/FONT-02", "case/FONT-03",
                             "case/FONT-05", "case/FONT-06", "field/text.face")),
    "hud-bank-font": ("tests/e2e/hud-bank-font.mjs", ("case/GXT-02", "case/FONT-01", "case/FONT-03",
                      "case/FONT-05", "case/FONT-06", "case/RENDER-03", "field/text.face", "field/text.size")),
    "standard-menu-preview": ("tests/e2e/standard-menu-preview.mjs", ("case/HOST-05", "case/RENDER-03")),
    "main-menu-appearance": ("tests/e2e/main-menu-appearance.mjs",
                             ("field/text.color", "case/APPEAR-01", "case/PROP-UX-04", "case/PROP-UX-05",
                              "case/PROP-UX-08", "case/PROP-UX-10")),
    "main-menu-preview-state": ("tests/e2e/main-menu-preview-state.mjs", ("case/MENU-UX-07", "case/MENU-UX-10")),
    "main-menu-interaction": ("tests/e2e/main-menu-interaction.mjs", (
        "field/editor.visible", "field/runtime.visible", "field/runtime.enabled", "field/runtime.condition",
        "field/focus.eligible", "field/focus.order", "field/focus.initial", "field/focus.up", "field/focus.down",
        "field/focus.left", "field/focus.right", "field/behavior.action", "field/behavior.trigger", "field/behavior.target",
        "case/ELTREE-03", "case/ELTREE-06", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05",
        "case/PROP-UX-07", "case/PROP-UX-08")),
    "main-menu-button": ("tests/e2e/main-menu-button.mjs", (
        "field/button.treatment", "field/button.art", "field/button.arrange", "field/button.gap",
        "field/state.transition", "field/state.time", "field/state.easing", "field/state.pressScale",
        "field/surface.fill", "field/surface.opacity", "field/surface.color", "field/surface.backImage",
        "field/surface.border", "field/surface.borderColor", "field/surface.borderWidth", "field/surface.borderStyle",
        "field/surface.corner", "field/surface.radius", "field/image.tint",
        "case/APPEAR-01", "case/SHARED-02", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08", "case/PROP-UX-10")),
    "main-menu-logo-appearance": ("tests/e2e/main-menu-logo-appearance.mjs", ("field/surface.opacity", "field/image.filter",
                                 "case/APPEAR-01", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-backdrop-opacity": ("tests/e2e/main-menu-backdrop-opacity.mjs", ("field/surface.opacity",
                                    "case/APPEAR-01", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-backdrop-tints": ("tests/e2e/main-menu-backdrop-tints.mjs",
                                ("field/sp.backdrop.frameTint", "field/sp.backdrop.textureTint",
                                 "case/APPEAR-01", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-backdrop-motion": ("tests/e2e/main-menu-backdrop-motion.mjs",
                                  ("field/motion.style", "field/sp.backdrop.fadeStep", "field/sp.backdrop.fadeInterval",
                                   "field/sp.backdrop.jitter", "field/sp.backdrop.phase", "case/APPEAR-01", "case/THMB-07",
                                   "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-highlight": ("tests/e2e/main-menu-highlight.mjs", (
        "field/sp.highlight.binding", "field/sp.highlight.fill", "field/sp.highlight.geometry",
        "field/sp.highlight.jitterX", "field/sp.highlight.jitterY", "field/sp.highlight.interval",
        "field/sp.highlight.step", "field/sp.highlight.phase", "field/motion.style",
        *(f"field/sp.highlight.{corner}.delta{axis}"
          for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight") for axis in "XY"),
        "field/surface.fill", "field/surface.backImage", "field/surface.opacity", "field/surface.border",
        "field/surface.borderStyle", "field/surface.borderColor", "field/surface.borderWidth",
        "field/image.address", "field/image.filter",
        *(f"field/uv.{corner}{axis}"
          for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight") for axis in "UV"),
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-cursor": ("tests/e2e/main-menu-cursor.mjs", (
        *(f"field/sp.cursor.{field}" for field in ("width", "height", "hotX", "hotY", "shadowX", "shadowY",
                                                   "tint", "shadow", "visible", "image.texture")),
        "field/image.mask", "field/image.filter", "field/surface.opacity", "field/runtime.visible", "field/runtime.condition",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-frames": ("tests/e2e/main-menu-frames.mjs", (
        "field/polygon.order", "field/surface.fill", "field/surface.color", "field/surface.opacity",
        "field/surface.border", "field/surface.borderColor", "field/surface.borderWidth",
        "field/surface.borderStyle", "field/surface.backImage", "field/image.address", "field/image.filter",
        *(f"field/polygon.{corner}{axis}" for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight") for axis in "XY"),
        *(f"field/uv.{corner}{axis}" for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight") for axis in "UV"),
        *(f"field/color.{corner}" for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight")),
        "case/APPEAR-01", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-image-layout": ("tests/e2e/main-menu-image-layout.mjs", ("field/image.fit", "field/image.address", "field/image.alignX",
                                "field/image.alignY", "field/image.filter", "field/image.cropX", "field/image.cropY",
                                "field/image.cropWidth", "field/image.cropHeight", "case/APPEAR-01", "case/PROP-UX-05")),
    "main-menu-image-geometry": ("tests/e2e/main-menu-image-geometry.mjs", (
        "field/layout.aspectLock", "field/layout.overflow", "field/layout.anchorX", "field/layout.anchorY",
        "field/layout.minWidth", "field/layout.maxWidth", "field/layout.minHeight", "field/layout.maxHeight",
        "field/runtime.visible", "field/editor.visible",
        *(f"field/uv.{corner}{axis}" for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight") for axis in "UV"),
        "field/image.fit", "field/image.alignX", "field/image.alignY", "field/image.address",
        "field/image.cropX", "field/image.cropY", "field/image.cropWidth", "field/image.cropHeight",
        "field/surface.fill", "field/surface.color",
        "field/surface.backImage", "field/surface.border", "field/surface.borderColor", "field/surface.borderWidth",
        "field/surface.borderStyle", "field/surface.corner", "field/surface.radius", "case/PROP-UX-03", "case/PROP-UX-04",
        "case/PROP-UX-05", "case/PROP-UX-08", "case/APPEAR-01")),
    "main-menu-imported-images": ("tests/e2e/main-menu-imported-images.mjs",
        ("field/sp.menu.logo.texture", "field/sp.backdrop.image.texture", "field/image.source", "field/image.mask",
         "field/button.art", "field/core.shared", "case/ASSET-01", "case/ASSET-02", "case/ASSET-03", "case/ASSET-04", "case/ASSET-UX-01",
         "case/SHARED-01", "case/SHARED-02", "case/SHARED-03")),
    "main-menu-image-resources": ("tests/e2e/main-menu-image-resources.mjs",
                                  ("field/sp.backdrop.image.texture", "field/sp.menu.logo.texture", "field/image.mask",
                                   "case/PROP-UX-04", "case/PROP-UX-05")),
    "main-menu-image-tint": ("tests/e2e/main-menu-image-tint.mjs",
                             ("field/image.tint", "case/APPEAR-01", "case/PROP-UX-04",
                              "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-placement": ("tests/e2e/main-menu-placement.mjs",
                            ("field/layout.placement", "field/layout.x", "field/layout.y",
                             "case/PROP-UX-02", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-layout": ("tests/e2e/main-menu-layout.mjs", (
        "field/menu.startX", "field/menu.startY", "field/menu.lineHeight", "field/menu.xMargin", "field/menu.borderPolicy",
        "field/menu.leftRightHelp", "section/screen-menu-layout-and-native-text-bindings",
        "field/layout.placement", "field/input.hitBounds", "case/PROP-UX-02", "case/PROP-UX-03",
        "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-sizing": ("tests/e2e/main-menu-sizing.mjs",
                         ("field/layout.sizing", "field/layout.width", "field/layout.height",
                          "case/PROP-UX-02", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-hit-area": ("tests/e2e/main-menu-hit-area.mjs",
                           ("field/input.hitBounds", "field/input.insetLeft", "field/input.insetTop",
                            "field/input.insetRight", "field/input.insetBottom",
                            "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
}


def accepted_editor_checks(receipts, candidate, specification):
    accepted = {}
    evidence_root = (ROOT / "out/test-runs/editor-only").resolve()
    for name, (script, _) in EDITOR_AREAS.items():
        receipt = receipts.get(name, {})
        if (receipt.get("outcome") != "Passed" or receipt.get("candidate") != candidate
                or receipt.get("specification") != specification or receipt.get("script") != script
                or type(receipt.get("gameplaySessionsStarted")) is not int
                or receipt["gameplaySessionsStarted"] != 0 or not receipt.get("playerBefore")
                or receipt["playerBefore"] != receipt.get("playerAfter")):
            continue
        evidence = (ROOT / receipt["evidence"]).resolve() if receipt.get("evidence") else None
        if (evidence and evidence.is_relative_to(evidence_root) and evidence.name == name + ".json"
                and evidence.is_file() and digest(evidence) == receipt.get("sha256")):
            accepted[name] = receipt
    return accepted


def pending_editor_requirements(rows, coverage, checks):
    pending = []
    for key in sorted(key for key in rows if key.startswith("A/")):
        editor = coverage["requirements"].get(key, {}).get("editorAcceptance", {})
        if editor.get("outcome") == "Not Applicable" and editor.get("reason"):
            continue
        required_areas = editor.get("requiredAreas", [])
        if (editor.get("outcome") != "Passed" or not required_areas
                or any(name not in checks or key[2:] not in EDITOR_AREAS[name][1] for name in required_areas)):
            pending.append(key)
    return pending


def verify_editor(area=None, *additional_areas):
    """Run the registered Windows editor checks without invoking a game suite."""
    if not current():
        print("Build the current Studio renderer with npm.cmd run build before verification.", file=sys.stderr)
        return 1
    spec = ROOT / "Prompt.md"
    rows = discover(spec.read_text(encoding="utf-8-sig").splitlines())
    specification = digest(spec)
    coverage_path = ROOT / "docs/coverage.json"
    coverage = json.loads(coverage_path.read_text(encoding="utf-8"))
    candidate = verification_identity()
    build = json.loads((STATE/"studio-build.json").read_text(encoding="utf-8"))
    run_dir = ROOT / "out/test-runs/editor-only" / uuid.uuid4().hex
    run_dir.mkdir(parents=True)
    areas = (area, *additional_areas) if area else additional_areas
    selected = {name: EDITOR_AREAS[name] for name in areas} if areas else EDITOR_AREAS
    scope = "full-editor"
    if areas:
        scope = next(iter(selected)) if len(selected) == 1 else "editor-areas"
    results = {}
    for name, (script, _) in selected.items():
        output = run_dir / (name + ".json")
        player_before = player_state()
        passed = subprocess.call(["node", "--experimental-strip-types", script, str(output)], cwd=ROOT) == 0
        player_after = player_state()
        observed = json.loads(output.read_text(encoding="utf-8")) if output.is_file() else {}
        no_game = type(observed.get("gameplaySessionsStarted")) is int and observed["gameplaySessionsStarted"] == 0
        passed = passed and observed.get("outcome") == "Passed" and no_game and player_before == player_after
        result = dict(outcome="Passed" if passed else "Failed",
                      gameplaySessionsStarted=observed.get("gameplaySessionsStarted"),
                      playerBefore=player_before, playerAfter=player_after,
                      evidence=output.relative_to(ROOT).as_posix(), script=script)
        results[name] = result
    final_candidate = verification_identity()
    stable = candidate == final_candidate and current()
    editor_path = STATE / "editor-acceptance.json"
    previous = json.loads(editor_path.read_text(encoding="utf-8")) if editor_path.is_file() else {}
    focused = accepted_editor_checks(previous.get("focusedChecks", {}), final_candidate, specification)
    for name, (_, requirements) in selected.items():
        result = results[name]
        output = run_dir / (name + ".json")
        receipt = dict(result, candidate=candidate, specification=specification,
                       sha256=digest(output) if output.is_file() else None,
                       outcome=result["outcome"] if stable else "Invalidated")
        if stable:
            focused[name] = receipt
        for requirement in requirements:
            key = "A/" + requirement
            existing = coverage["requirements"][key]
            if rows[key]["source"] != existing["source"] or rows[key]["name"] != existing["name"]:
                raise ValueError("Reconcile changed requirement " + key + " before assigning editor evidence.")
            editor = existing.setdefault("editorAcceptance", {"outcome":"Partial"})
            editor.setdefault("areas", {})[name] = receipt
            existing.setdefault("runtimeAcceptance", {"outcome":"Unmapped"})
    coverage["editorScope"] = dict(specification=specification, unmappedOutcome="Unmapped",
                                   runtimeEvidence="Historical product results retain their original specification identity.")
    save(coverage_path, coverage)
    accepted = accepted_editor_checks(focused, final_candidate, specification)
    pending = pending_editor_requirements(rows, coverage, accepted)
    missing_areas = sorted(EDITOR_AREAS.keys() - accepted.keys())
    checks_passed = stable and all(item["outcome"] == "Passed" for item in results.values())
    complete = stable and not missing_areas and not pending
    report = dict(scope=scope, candidate=candidate, finalCandidate=final_candidate,
                  candidateStable=stable, specification=specification, build=build,
                  checks=results, focusedChecks=focused, missingEditorAreas=missing_areas,
                  gameplayStayedStopped=all(type(item["gameplaySessionsStarted"]) is int
                                            and item["gameplaySessionsStarted"] == 0 for item in results.values()),
                  editorAcceptance="Passed" if complete else "Incomplete", pendingRequirements=pending)
    save(run_dir / "report.json", report)
    save(editor_path, report)
    if not stable:
        print("Candidate changed during verification. Rerun the same checks against the completed build.", file=sys.stderr)
    print(f"Editor checks: {'Passed' if checks_passed else 'Failed'}. Full editor acceptance: {report['editorAcceptance']}. "
          f"Report: {(run_dir/'report.json').relative_to(ROOT).as_posix()}")
    return 0 if complete or (areas and checks_passed) else 1


def verify(gate,fresh=False):
    editor_path = STATE / "editor-acceptance.json"
    editor = json.loads(editor_path.read_text(encoding="utf-8")) if editor_path.is_file() else {}
    spec = ROOT / "Prompt.md"
    lines = spec.read_text(encoding="utf-8-sig").splitlines()
    rows = discover(lines)
    identity = digest(spec)
    coverage_path = ROOT / "docs/coverage.json"
    previous = json.loads(coverage_path.read_text(encoding="utf-8"))
    editor_candidate = verification_identity()
    focused = accepted_editor_checks(editor.get("focusedChecks", {}), editor_candidate, identity)
    pending = pending_editor_requirements(rows, previous, focused)
    if not current() or EDITOR_AREAS.keys() - focused.keys() or pending:
        print("Gate A Incomplete; Gate B Deferred. Complete the focused stopped-editor checks "
              "and requirement mappings on the current candidate before Play Game verification.")
        return 1
    manifest_path = STATE / "installation.json"
    observed = inventory(ROOT / "game-data")
    player_before = player_state()
    baseline = json.loads(manifest_path.read_text(encoding="utf-8"))
    same = baseline["entries"] == observed["entries"] and baseline["sha256"] == observed["sha256"]
    # Partial witnesses have their own IDs. Never promote the broader named case
    # on the strength of a subset (e.g. ENG-01 still needs player-save isolation).
    def witness(key, name, sites, test, evidence, passed):
        rows["A/increment/" + key] = dict(gate="A", name=name, section="Phase 1 / early Windows proof",
             implementation=sites, tests=[test], evidence=evidence, result="Passed" if passed else "Failed")

    witness("installation", "Installed resource inventory matches its protected baseline",
        ["tools/installation.py"], "python tools/studio.py inventory",
        [dict(path="docs/local-state/installation.json", sha256=digest(manifest_path))], same)
    for key, name, command, sites in (
        ("engine-evidence","Retained captures and the live pinned engine sources must match the accepted build",
         [sys.executable,"tests/integration/test_engine_evidence.py"],["tools/engine_evidence.py","tools/candidate.py"]),
        ("authoring-journal","Revision conflict rejection, interrupted-file recovery and history validation",
         [sys.executable,"tests/integration/test_authoring.py"],["src/services/authoring.py","src/services/connect.py"]),
        ("host-resources","Read-only loopback manifest, real GXT range reads and isolated response headers",
         ["node","--test","tests/integration/resource-host.test.cjs"],["src/studio/runtime-host/server.cjs"])):
        result=subprocess.run(command,cwd=ROOT,capture_output=True,text=True)
        path=STATE/(key+"-test.json")
        save(path,dict(exitCode=result.returncode,output=(result.stdout+result.stderr).strip(),
             test=digest(ROOT/command[-1]),inputs={site:digest(ROOT/site) for site in sites}))
        witness(key,name,sites," ".join(command),[dict(path=path.relative_to(ROOT).as_posix(),sha256=digest(path))],result.returncode==0)
    shell_test = "tests/e2e/embedded-engine.mjs"
    command = ["node", shell_test, "--shell"]
    shell_path = ROOT / "out/test-runs/windows-shell/observations.json"
    shell_ok = False
    shell_evidence = []
    if (ROOT / "out/studio-build/renderer/index.html").is_file():
        if current() or subprocess.run(["npm.cmd", "run", "build"], cwd=ROOT, capture_output=True).returncode == 0:
            ret = subprocess.run(command, cwd=ROOT)
            if ret.returncode == 0 and shell_path.is_file():
                observed_shell = json.loads(shell_path.read_text())
                shell_ok = (observed_shell["platform"] == "win32" and observed_shell["outcome"] == "Passed"
                    and [r["id"] for r in observed_shell["checks"]] == ["startup", "invalid-connection"])
                shell_evidence = [dict(path=shell_path.relative_to(ROOT).as_posix(), sha256=digest(shell_path))]
    witness("disconnected-shell", "Windows startup, disabled Play and invalid installation rejection with zero guests",
        ["src/studio/main/index.cjs", "src/studio/renderer/connect-dialog.tsx"],
        " ".join(command), shell_evidence, shell_ok)
    layout_case = "tests/e2e/window-layout.mjs"
    layout_file = ROOT / "out/test-runs/window-layout/observations.json"
    layout_ok = shell_ok and subprocess.run(["node",layout_case], cwd=ROOT).returncode == 0
    layout_proof = [dict(path=layout_file.relative_to(ROOT).as_posix(),sha256=digest(layout_file))] if layout_file.is_file() else []
    witness("window-layout", "Native window bounds and keyboard/pointer pane sizes survive exiting and reopening Studio",
        ["src/studio/main/index.cjs","src/studio/renderer/studio.tsx"], "node " + layout_case,
        layout_proof, layout_ok)
    dialogs = json.loads(layout_file.read_text()).get("dialogs",[]) if layout_ok else []
    expected_paths = {(origin,end) for origin in ("startup","File","Not Connected") for end in ("Cancel","Escape","Outside")}
    one_shell = dict(windows=1,attached=0,otherContents=0)
    dialogs_ok = (len(dialogs)==9 and {(d["origin"],d["dismissal"]) for d in dialogs}==expected_paths
                  and all(d["opened"]==one_shell and d["closed"]==one_shell and d["focusReturned"]=="Not Connected"
                          and d["focus"]==["Cancel","Installation Folder","Browse","Cancel","Installation Folder"]
                          and d["colors"]["popover"]==d["colors"]["background"] for d in dialogs))
    dialog_sources=["src/studio/renderer/components/ui/dialog.tsx","src/studio/renderer/connect-dialog.tsx","src/studio/renderer/studio.tsx"]
    rows["A/case/CONN-02"].update(implementation=dialog_sources,tests=["node "+layout_case],evidence=layout_proof,
        result="Passed" if dialogs_ok else "Failed",next="Recheck official dialog controls, tokens and focus on shell changes.")
    caption_test="tests/e2e/window-caption.mjs"
    caption_dir=ROOT/"out/test-runs/window-caption"
    caption_file=caption_dir/"observations.json"
    caption_ok=shell_ok and subprocess.run(["node",caption_test],cwd=ROOT).returncode==0
    caption=json.loads(caption_file.read_text()) if caption_ok else {}
    for case,theme in (("CAPTION-02","dark"),("CAPTION-03","light")):
        entry=caption.get("cases",{}).get(theme,{})
        picture=caption_dir/(theme+".png")
        ok=(caption.get("outcome")=="Passed" and entry.get("systemCommands",{}).get("maximizeRestore")
            and picture.is_file() and digest(picture)==entry.get("sha256"))
        rows["A/case/"+case].update(implementation=["src/studio/main/index.cjs","src/studio/renderer/studio.tsx",
                "src/studio/renderer/styles/studio.css"], tests=["node "+caption_test,"tests/e2e/native_caption.py"],
            evidence=[dict(path=p.relative_to(ROOT).as_posix(),sha256=digest(p))
                      for p in (caption_file,picture) if p.is_file()],
            result="Passed" if ok else "Failed",next="Recheck on changes to the native window, styling, theme or Electron.")
    caption_proof=[dict(path=caption_file.relative_to(ROOT).as_posix(),sha256=digest(caption_file))] if caption_file.is_file() else []
    aligned=caption_ok and set(caption.get("cases",{}))=={"dark","light","system"}
    for theme,case in caption.get("cases",{}).items():
        picture=caption_dir/(theme+".png")
        aligned=aligned and len(case.get("alignment",{}).get("nativeGlyphs",[]))==3 and picture.is_file() and digest(picture)==case["sha256"]
        if aligned:
            caption_proof.append(dict(path=picture.relative_to(ROOT).as_posix(),sha256=case["sha256"]))
    interaction=caption.get("interaction",{})
    optically_checked=aligned and interaction.get("escapeRetainedFocus") and interaction.get("reopenedTheme")=="dark"
    for state_name in ("focus","hover"):
        picture=caption_dir/(state_name+".png")
        capture=interaction.get("statePictures",{}).get(state_name,{})
        optically_checked=optically_checked and picture.is_file() and capture.get("sha256")==digest(picture)
        if optically_checked:
            caption_proof.append(dict(path=picture.relative_to(ROOT).as_posix(),sha256=capture["sha256"]))
    for key,passed in (("CAPTION-05",aligned),("CAPTION-06",optically_checked)):
        rows["A/case/"+key].update(implementation=["src/studio/renderer/studio.tsx","src/studio/renderer/styles/studio.css"],
            tests=["node "+caption_test,"tests/e2e/native_caption.py"],evidence=caption_proof,
            result="Passed" if passed else "Failed",next="Repeat the native target and glyph measurements when caption geometry changes.")
    engine_test = "node tests/e2e/embedded-engine.mjs"
    engine_proof = []
    suite_mode="Not Run"
    source = context = nonce = None
    run_root = ROOT / "out/test-runs/embedded-engine"
    receipt_path=STATE/"embedded-suite-receipt.json"
    source_error=None
    engine_ok = False
    editing_ok = row_ok = drag_ok = camera_ok = inspector_ok = history_ok = False
    warm_ok = False
    modal_ok = False
    disconnect_ok=False
    commit_guard_ok=False
    english_ok=False
    live_theme_ok=False
    design_ok = False
    workspace_ok = False
    draft_ok = False
    close_ok = False
    sizes_ok = False
    nudge_ok = False
    number_ok = False
    bound_navigation_ok = False
    search_ok = False
    drop_ok = False
    build_report = STATE / "engine-build.json"
    if shell_ok and build_report.exists():
        built = json.loads(build_report.read_text())
        artifacts = ROOT / "out/game-builds/wasm-release/src"
        pair_current = all((artifacts / name).is_file() and digest(artifacts / name) == h
                           for name, h in built["artifacts"].items())
        glue=artifacts / "studio-design.mjs"
        design_current = ((artifacts/"studio-design.wasm").is_file() and digest(artifacts / "studio-design.wasm") == built["design"] and glue.is_file()
                          and digest(glue) == built.get("designLoader"))
        try:
            source=source_identity(built)
        except (ValueError,OSError,subprocess.CalledProcessError) as exc:
            source_error=str(exc)
        if pair_current and design_current and source and current() and verification_identity() == editor_candidate:
            context=run_context(editor_candidate,source)
            receipt=None
            if same and not fresh and receipt_path.is_file():
                try:
                    saved=json.loads(receipt_path.read_text())
                    if can_reuse(saved,context,run_root,baseline["sha256"]):
                        receipt=saved
                except (ValueError,KeyError,OSError):
                    pass
            if receipt:
                nonce=receipt["nonce"]
                suite_mode="Reused"
                exit_code=0
            else:
                suite_mode="Executed"
                nonce=uuid.uuid4().hex
                run=subprocess.run(["node",shell_test],cwd=ROOT,env={**os.environ,"STUDIO_PROOF_NONCE":nonce})
                exit_code=run.returncode
            if (run_root / "observations.json").is_file():
                result = json.loads((run_root / "observations.json").read_text())
                checks = {x["id"]: x for x in result["checks"]}
                def retained(name, expected):
                    path=run_root / name
                    if not path.is_file() or not expected or digest(path)!=expected:
                        return False
                    engine_proof.append(dict(path=path.relative_to(ROOT).as_posix(),sha256=expected))
                    return True
                same_candidate=(result.get("run")==nonce and result.get("engine")==built and
                                result.get("studio")==json.loads((STATE/"studio-build.json").read_text()))
                if same_candidate:
                    retained("observations.json",digest(run_root/"observations.json"))
                    catalogue=checks.get("english-catalogue",{})
                    translated=checks.get("translated-candidate",{})
                    compiled_table=STATE/"catalogue-build.json"
                    catalogue_matches=(compiled_table.is_file() and json.loads(compiled_table.read_text())==dict(
                        table=digest(ROOT/"engine/revc/src/core/MenuScreensCustom.cpp"),
                        flags=built["compileCommands"],output=digest(ROOT/"resources/catalogue/wasm-menus.json")))
                    english_ok=(catalogue_matches and catalogue.get("screenSlots")==43 and catalogue.get("layouts")==41 and
                                catalogue.get("rows")==152 and catalogue.get("runtimeAdditions")==0 and
                                catalogue.get("menuCaption",{}).get("text")=="Options" and
                                catalogue.get("optionsTitle",{}).get("text")=="OPTIONS" and
                                catalogue.get("browserLanguage","").startswith("fr") and
                                translated.get("metadataCreated") is False and translated.get("gameViews")==0 and
                                retained("registered-menus.json",catalogue.get("table")))
                    guard=checks.get("commit-guard",{})
                    live_theme=checks.get("theme-live",{})
                    choices=live_theme.get("choices",[])
                    live_theme_ok=(bool(live_theme.get("session")) and len(choices)==3 and
                                   {c["choice"] for c in choices}=={"light","dark","system"} and
                                   all(c["focused"] and c["resumed"]>c["parked"] for c in choices))
                    cancelled=checks.get("cancel-validation",{})
                    commit_guard_ok=(guard.get("accepted") is False and guard.get("disabled") is True and
                                     guard.get("open") is True and cancelled.get("recordUnchanged") and
                                     cancelled.get("duplicateRejected") and cancelled.get("gameViews")==0)
                    options=checks.get("options",{})
                    engine_ok=(checks.get("back",{}).get("ack")==2 and options.get("ack")==1 and
                               retained("main-menu.png",options.get("mainCapture")) and retained("options.png",options.get("optionsCapture")))
                    modal=checks.get("change-game-modal",{})
                    modal_ok=bool(modal.get("hiddenMuted") and modal.get("staleRejected") and modal["gameViewsAfterChange"]==0
                                  and modal["oldSession"]!=modal["newSession"] and modal["acceptedConnections"]==2)
                    dropped=checks.get("folder-drop",{})
                    drop_ok=bool(modal_ok and dropped.get("preservedOnFile") and dropped.get("preservedOnMultiple") and
                        dropped.get("unicodePath") and dropped.get("pendingOnly") and modal.get("invalidDropRecovered") and
                        modal.get("validDropAcceptedOnce") and modal.get("qaRecordUnchanged"))
                    design_ok=(checks.get("design-navigation",{}).get("gameViews")==0 and
                               retained("design-backdrop.png",checks.get("design-backdrop",{}).get("capture")))
                    camera=checks.get("canvas-view",{})
                    camera_ok=bool(camera.get("tabRoundTrip") and camera["gameViews"]==0)
                    strip=checks.get("document-strip",{})
                    documents=checks.get("document-workspace",{})
                    workspace_ok=bool(exit_code==0 and strip.get("gameViews")==0 and strip.get("keyboardClose") and
                        strip.get("geometry",{}).get("pairVisible") and documents.get("restoredAfterChange") and
                        documents.get("restoredAfterRestart") and documents.get("returnedFromPlay") and documents.get("staleRejected") and
                        retained("document-strip.png",strip.get("capture")))
                    edit=checks.get("design-authoring",{})
                    history=checks.get("history-dock",{})
                    history_ok=bool(history.get("time") and history.get("undo") and history.get("redo") and history.get("restored"))
                    logo=checks.get("embedded-logo",{})
                    editing_ok=(bool(edit.get("reopenedApplication")) and bool(checks.get("return-to-design",{}).get("sameGuest"))
                        and retained("design-logo-moved.png",edit.get("movedDesign"))
                        and retained("play-logo-moved.png",logo.get("moved",{}).get("capture"))
                        and retained("play-logo-restored.png",logo.get("restored",{}).get("capture"))
                        and retained("play-logo-restarted.png",checks.get("restart",{}).get("capture")))
                    row=checks.get("options-row",{})
                    sizes=checks.get("preview-sizes",{})
                    nudge=checks.get("keyboard-move",{})
                    entry=checks.get("number-entry",{})
                    navigation=checks.get("bound-design-navigation",{})
                    routes=navigation.get("cases",[])
                    bound_navigation_ok=bool(exit_code==0 and [r["mode"] for r in routes]==["stopped","paused"] and
                        all(r["target"]=="MENUPAGE_OPTIONS" and r["initial"]+1==r["committed"] and
                            r["startsDuringNavigation"]==0 and r["invalidRecovered"] for r in routes) and
                        routes[0]["reconnected"] and routes[1]["parked"]["revision"]==routes[1]["initial"] and
                        routes[1]["resumed"]["revision"]==routes[1]["committed"] and
                        routes[1]["resumed"]["optionsActions"]==routes[1]["parked"]["optionsActions"] and
                        routes[1]["actualTarget"]["screen"]==27 and
                        routes[1]["actualTarget"]["optionsActions"]==routes[1]["resumed"]["optionsActions"]+1 and
                        navigation["restored"]==routes[1]["committed"]+1)
                    number_ok=bool(exit_code==0 and entry.get("invalid")=="17001" and entry.get("escaped") and
                        entry["committed"]==entry["initial"]+1 and entry["published"]==entry["committed"]+2 and
                        entry["value"]==241.75 and entry["play"]["rendered"]["firstMainRevision"]==entry["published"] and
                        retained("play-typed-position.png",entry["play"]["capture"]))
                    nudge_ok=bool(exit_code==0 and nudge.get("cancelled") and nudge.get("geometry")=={"layout.x":325,"layout.y":259} and
                        nudge["fine"]==nudge["baseline"]+3 and nudge["coarse"]==nudge["fine"]+1 and
                        nudge["saved"]==nudge["coarse"]+2 and nudge["restored"]==nudge["saved"]+4 and
                        nudge["optionsActions"]==1 and nudge["play"]["rendered"]["firstMainRevision"]==nudge["saved"] and
                        retained("play-keyboard-move.png",nudge["play"]["capture"]))
                    samples=sizes.get("samples",[])
                    sizes_ok=bool(exit_code==0 and sizes.get("initial")==[800,600] and sizes["guestStarts"]==1 and
                        sizes["optionsActions"]==1 and sizes["baseRevision"]+1==sizes["editedRevision"]==sizes["undoRevision"]-1 and
                        [(s["width"],s["height"]) for s in samples]==[(800,600),(1280,720)] and all(
                            s["raster"]["revision"]==sizes["editedRevision"] and
                            [s["width"],s["height"]]==[s["raster"]["width"],s["raster"]["height"]] and
                            retained(f'design-viewport-{s["width"]}x{s["height"]}.png',s["design"]) and
                            retained(f'play-viewport-{s["width"]}x{s["height"]}.png',s["capture"]) for s in samples))
                    row_ok=(row.get("restoredFocus")==1 and
                            retained("design-options-edited.png",row.get("designCapture")) and
                            retained("design-options-restored.png",row.get("stockDesignCapture")) and
                            retained("play-options-edited.png",row.get("edited",{}).get("capture")) and
                            retained("play-options-restored.png",row.get("restored",{}).get("capture")))
                    found=checks.get("element-search",{})
                    search_ok=bool(row_ok and found.get("selected")=="MENUPAGE_START_MENU/entry/1" and
                        found.get("filterRestored") and found.get("revealFocused") and found.get("tabLocalSearch") and
                        found.get("gameViews")==0 and len(found.get("layouts",[]))==2)
                    inspector=checks.get("property-inspector",{})
                    draft=checks.get("numeric-draft",{})
                    draft_ok=bool(exit_code==0 and draft.get("element")=="MENUPAGE_START_MENU/entry/1" and
                        draft.get("field")=="layout.y" and draft.get("partial")=="-" and draft.get("journal") and
                        draft.get("recoveredAfterClose") and draft.get("isolatedByOwner") and draft.get("reconnected") and
                        draft["corrected"]==draft["baseline"]+1 and draft["undone"]==draft["corrected"]+1 and
                        draft["play"]["rendered"]["firstMainRevision"]==draft["undone"] and
                        retained("play-options-draft-undo.png",draft["play"]["capture"]))
                    close=checks.get("safe-document-close",{})
                    routes={(entry["route"],entry["active"]) for entry in close.get("closed",[])}
                    close_ok=bool(draft_ok and workspace_ok and {("mouse-menu",False),("button",False),
                        ("button",True),("keyboard-menu",True),("shortcut",True)}<=routes and
                        close.get("restoredElement")=="true" and close.get("final")==["MENUPAGE_START_MENU"] and
                        close.get("unchangedJournal")==draft["journal"] and close.get("validCommit")==draft["corrected"] and
                        close.get("restoredRevision")==draft["undone"] and close.get("gameStarts")==0)
                    inspector_ok=(row_ok and inspector.get("searchByCategory") and inspector.get("searchByField")
                        and inspector.get("restoredCollapsed") and inspector.get("clearedOnSelection") and inspector["gameViews"]==0)
                    drag=checks.get("drag-transaction",{})
                    drag_ok=(exit_code==0 and result["outcome"]=="Passed" and drag.get("cancelledWithoutWrite") and
                             drag["endRevision"]==drag["startRevision"]+1 and drag["pointerActionCount"]==1 and
                             retained("play-options-dragged.png",drag.get("appliedDrag",{}).get("capture")))
                    warm=checks.get("clean-01",{})
                    warm_ok=(drag_ok and warm.get("before")==warm.get("after") and
                             warm.get("pointerActions")==1 and len(warm["sessions"])==3 and
                             warm["before"]["retail"]==baseline["sha256"] and
                             retained("play-options-repeat.png",warm.get("repeatedCapture")))
                    disconnected=checks.get("disconnect",{})
                    disconnect_ok=(exit_code==0 and disconnected.get("hostClosed") and disconnected.get("oldGuestReleased")
                        and disconnected.get("readEditPlayRejected") and disconnected["reloadedGeneration"]>disconnected["generation"]
                        and retained("play-before-disconnect.png",disconnected.get("beforeDisconnect",{}).get("capture")))
    witness("embedded-navigation", "Real reVC raster progression, Main Menu to Options to Back and Stop",
            ["src/studio/runtime-host/server.cjs", "tools/patches/studio-diagnostics.patch"],
            engine_test, engine_proof, engine_ok)
    witness("english-catalogue","Reject translated GXT, connect in English and compare the populated engine tables with compiled layouts",
            ["tools/installation.py","src/services/connect.py","tools/menu_catalogue.py","tools/patches/studio-diagnostics.patch"],
            engine_test,engine_proof,english_ok and engine_ok)
    witness("design-backdrop","Installed Main Menu artwork in isolated Design and connected document navigation",
            ["src/designer/texture-dictionary.ts","src/studio/renderer/design-canvas.tsx"],engine_test,engine_proof,design_ok)
    witness("logo-authoring","Isolated logo position edit, undo, redo, reconnect, pause, reset and measured game pixels",
            ["src/services/authoring.py","src/studio/renderer/element-properties.tsx","tools/patches/studio-diagnostics.patch"],
            engine_test,engine_proof,editing_ok)
    witness("options-row","Options row GXT caption, shared scalable glyph layout, isolated position and horizontal scale edits, reopen and real pointer Action",
            ["src/core/menu-document.ts","src/designer/menu-text.ts","src/services/authoring.py","tools/patches/studio-diagnostics.patch"],
            engine_test,engine_proof,row_ok)
    witness("document-camera","Zoom shortcut, middle-button pan, Fit and per-tab view restoration",
            ["src/studio/renderer/design-canvas.tsx","src/studio/renderer/studio.tsx"],engine_test,engine_proof,camera_ok)
    witness("document-workspace","Open source screens, switch and close overflowing tabs, recover each installation's selections and camera on reconnect and after Play",
            ["src/studio/renderer/documents.tsx","src/studio/main/index.cjs","src/studio/renderer/studio.tsx"],
            engine_test,engine_proof,workspace_ok)
    witness("numeric-draft","Recover incomplete Options coordinates across document close and installation changes, correct once, Undo, reconnect and Play the saved revision",
            ["src/studio/renderer/element-properties.tsx","src/studio/renderer/documents.tsx","src/studio/main/index.cjs"],
            engine_test,engine_proof,draft_ok)
    witness("preview-sizes","Choose 800 by 600 and 1280 by 720, move Options at half zoom, reconnect and verify the same authored coordinates, ink and action in the resized game",
            ["src/studio/renderer/design-canvas.tsx","src/studio/runtime-host/guest/boot.ts","tools/patches/studio-diagnostics.patch"],
            engine_test,engine_proof,sizes_ok)
    witness("keyboard-move","Fine and coarse canvas nudges, cancellation, separate field stepping, saved geometry and real Options navigation after restarting Studio",
            ["src/core/menu-document.ts","src/studio/renderer/design-canvas.tsx","src/studio/renderer/studio.tsx"],
            engine_test,engine_proof,nudge_ok)
    witness("number-entry","Validate, recover and cancel invalid input, preview fractional geometry, commit on Enter and verify the saved revision in Play",
            ["src/studio/renderer/element-properties.tsx","src/studio/renderer/studio.tsx"],engine_test,engine_proof,number_ok)
    witness("bound-design-navigation","Author and follow Main Menu Options across Design, Elements, history, reconnect and explicit Play",
            ["src/studio/renderer/documents.tsx","src/studio/renderer/design-canvas.tsx","src/studio/renderer/studio.tsx",
             "src/studio/renderer/element-properties.tsx","src/services/authoring.py","tools/patches/studio-diagnostics.patch"],
            engine_test,engine_proof,all([bound_navigation_ok,row_ok,nudge_ok,draft_ok,number_ok,drag_ok,close_ok,sizes_ok]))
    witness("element-search","Inspect grouped source layouts, filter Elements by type and name, restore focus and edit the selected Options instance through real Play",
            ["src/core/menu-document.ts","src/studio/renderer/features/interface-tool/elements/elements.tsx","src/studio/renderer/documents.tsx"],
            engine_test,engine_proof,search_ok)
    witness("folder-drop","Select one OS folder in Connect Game, reject malformed drops and recover or replace the live connection after explicit submission",
            ["src/studio/preload/bridge.cjs","src/studio/main/index.cjs","src/studio/renderer/connect-dialog.tsx"],
            engine_test,engine_proof,drop_ok and workspace_ok)
    witness("property-inspector","Search Properties, collapsible categories, selection identity, responsive axis fields and saved edits",
            ["src/studio/renderer/element-properties.tsx","src/studio/renderer/styles/studio.css"],
            engine_test,engine_proof,inspector_ok)
    witness("history-dock","Collapsible History presents the timestamped transaction, Undo/Redo cursor and restored record",
            ["src/services/authoring.py","src/studio/renderer/history.tsx","src/studio/renderer/studio.tsx"],
            engine_test,engine_proof,history_ok)
    witness("drag-transaction","Cancelled and committed Options drags, one journal transaction, live pointer Action and warm runtime base reuse",
            ["src/studio/renderer/design-canvas.tsx","src/services/authoring.py","tools/asset_base.py"],engine_test,engine_proof,drag_ok)
    witness("disconnect","Disconnect closes the suspended guest and HTTP host, clears documents and restores the saved geometry after reconnect",
            ["src/studio/main/index.cjs","src/studio/renderer/documents.tsx","src/studio/renderer/design-canvas.tsx"],engine_test,engine_proof,disconnect_ok)
    player_after=player_state()
    same = same and inventory(ROOT / "game-data")["sha256"] == baseline["sha256"]
    candidate=verification_identity()
    if (suite_mode=="Executed" and all([same,player_before==player_after,engine_ok,editing_ok,
            row_ok,camera_ok,design_ok,drag_ok,warm_ok,inspector_ok,history_ok,modal_ok,disconnect_ok,
            commit_guard_ok,english_ok,live_theme_ok,workspace_ok,search_ok,drop_ok,draft_ok,close_ok,sizes_ok,nudge_ok,number_ok,bound_navigation_ok]) and candidate==context["candidate"] and source_identity(built)==source):
        save(receipt_path,dict(context=context,nonce=nonce,records=records(),warm=warm["after"],
             files={Path(entry["path"]).name:entry["sha256"] for entry in engine_proof}))
    protected = dict(playerBefore=player_before,playerAfter=player_after,retailUnchanged=same)
    protected_path=STATE / "player-integrity.json"
    save(protected_path,protected)
    witness("protected-inputs","Retail installation and ordinary Windows player folder retain their fingerprints across the suite",
            ["tools/protected_inputs.py","tools/installation.py"], engine_test,
            [dict(path=protected_path.relative_to(ROOT).as_posix(),sha256=digest(protected_path))],
            engine_ok and same and player_before==player_after)
    rows["A/case/CLEAN-01"].update(
        implementation=["tools/asset_base.py","src/studio/main/index.cjs","src/studio/renderer/design-canvas.tsx"],
        tests=[engine_test, "python tests/e2e/warm_inputs.py"], evidence=[*engine_proof,
            dict(path=protected_path.relative_to(ROOT).as_posix(),sha256=digest(protected_path))],
        result="Passed" if warm_ok and same and player_before==player_after else "Failed",
        next="Repeat when engine, resource preparation, drag or session lifecycle inputs change.")
    rows["A/case/TAB-03"].update(implementation=["src/studio/renderer/documents.tsx","src/studio/renderer/studio.tsx",
        "src/studio/renderer/element-properties.tsx"],tests=[engine_test,"tests/e2e/document-close.mjs"],evidence=engine_proof,
        result="Passed" if close_ok and same and player_before==player_after else "Failed",
        next="Recheck pointer and keyboard close, pending edits, empty workspace, reconnect and explicit Play when documents change.")
    rows["A/case/CONN-08"].update(implementation=["src/studio/main/index.cjs","src/studio/runtime-host/guest/boot.ts",
        "src/studio/renderer/connect-dialog.tsx","src/studio/renderer/studio.tsx"],tests=[engine_test],evidence=engine_proof,
        result="Passed" if modal_ok and same and player_before==player_after else "Failed",
        next="Recheck actual modal focus, cancellation and accepted transitions after host or connection changes.")
    rows["A/case/CONN-03"].update(implementation=[*dialog_sources,"src/studio/main/index.cjs","src/services/connect.py"],
        tests=["node "+layout_case,engine_test],evidence=[*layout_proof,*engine_proof],
        result="Passed" if dialogs_ok and commit_guard_ok and same and player_before==player_after else "Failed",
        next="Repeat the three clean launches, cancellation and commit checks on connection or dialog changes.")
    rows["A/case/CAPTION-09"].update(implementation=["src/studio/renderer/studio.tsx","src/studio/main/index.cjs"],
        tests=[engine_test],evidence=engine_proof,result="Passed" if live_theme_ok and same and player_before==player_after else "Failed",
        next="Recheck all theme choices and input ownership in an active embedded session.")
    focused = accepted_editor_checks(focused, candidate, identity)
    for key, row in rows.items():
        earlier = previous.get("requirements", {}).get(key, {})
        for scope in ("editorAcceptance", "runtimeAcceptance"):
            if scope in earlier:
                row[scope] = earlier[scope]
        runtime = row.get("runtimeAcceptance", {})
        if (row["gate"] == "A" and row["result"] == "Not Run" and not row["tests"]
                and runtime.get("outcome") == "Not Applicable" and runtime.get("reason")):
            required = row.get("editorAcceptance", {}).get("requiredAreas", [])
            if required and all(name in focused for name in required):
                row.update(tests=[focused[name]["script"] for name in required],
                           evidence=[dict(path=focused[name]["evidence"], sha256=focused[name]["sha256"])
                                     for name in required], result="Passed", next="")
    scope_metadata = {"editorScope":previous["editorScope"]} if "editorScope" in previous else {}
    save(coverage_path, dict(specification=identity,
         source="Prompt.md (one-based lines; full rows/sections define applicability and expected result)",
         targets={"A": "Windows Electron Studio, isolated Design and embedded adapted reVC",
                  "B": "Accepted revision, independently extracted Web ZIP over HTTP(S)"},
         requirements=rows, **scope_metadata))
    results = {key: value["result"] for key, value in rows.items() if gate == "final" or value["gate"] == gate}
    missing = [key for key in results if not rows[key]["tests"]]
    gate_a = (candidate == editor_candidate and EDITOR_AREAS.keys() <= focused.keys()
              and all(v["result"] == "Passed" for v in rows.values() if v["gate"] == "A"))
    gate_b = gate_a and gate == "final" and all(v["result"] == "Passed" for v in rows.values() if v["gate"] == "B")
    report = dict(scope=gate, specification=identity,candidate=candidate,embeddedSuite=suite_mode,
                  source=source,sourceError=source_error,focusedEditorChecks=focused,
                  gateA="Verified" if gate_a else "Incomplete",
                  gateB="Verified" if gate_b else "Incomplete" if gate_a else "Deferred",
                  assetBaselineMatches=same, assetIdentity=observed["sha256"],
                  inputEvidence=str(manifest_path.relative_to(ROOT).as_posix()),
                  missingExecutableMappings=missing, results=results)
    save(STATE / "completion.json", report)
    print(f"Embedded suite: {suite_mode}. Gate A {report['gateA']}; Gate B {report['gateB']}. {len(missing)} missing test mappings. "
          f"Protected installation matches inventory: {same}")
    return 0 if (gate_b if gate == "final" else gate_a) and not missing else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("inventory")
    sub.add_parser("build")
    verify_args=sub.add_parser("verify")
    verify_mode=verify_args.add_mutually_exclusive_group(required=True)
    verify_mode.add_argument("--gate", choices=["A", "final"])
    verify_mode.add_argument("--editor-only", action="store_true",
                             help="Use only the real Windows editor checks and report gameplay starts.")
    verify_args.add_argument("--editor-area", action="append", choices=sorted(EDITOR_AREAS),
                             help="Run a focused editor area. Repeat to check several areas in one report.")
    verify_args.add_argument("--fresh",action="store_true",help="Execute the embedded Windows suite even with a matching receipt.")
    args = parser.parse_args()
    if args.command == "verify":
        if args.editor_only:
            if args.fresh:
                parser.error("--fresh is for the product gate verifier")
            sys.exit(verify_editor(*(args.editor_area or ())))
        if args.editor_area:
            parser.error("--editor-area requires --editor-only")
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
