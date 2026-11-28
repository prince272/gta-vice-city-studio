"""Run the registered service and verifier tests without acquiring a desktop."""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
import json
import re
import subprocess
import sys
import tempfile
import time

from storage import ROOT


@dataclass(frozen=True)
class Suite:
    name: str
    description: str
    script: str
    sites: tuple[str, ...]

    def command(self):
        if self.script.endswith(".py"):
            return [sys.executable, self.script]
        return ["node", "--test", "--test-reporter=tap", self.script]

    def reproduction(self):
        return ["python" if part == sys.executable else part for part in self.command()]


STANDARD_MENU_INPUTS = ("resources/catalogue/briefs-layout.json", "resources/catalogue/statistics-layout.json","resources/catalogue/display-settings.json",
                        "resources/catalogue/game-map.json","src/core/game-map.ts","src/core/map-radar.ts","src/designer/game-map.ts",
                        "src/core/legacy-menu.ts","resources/catalogue/legacy-menus.json","src/core/standard-screen-layout.ts","resources/catalogue/standard-screen-layouts.json",
                        "resources/catalogue/audio-settings.json","src/core/audio-settings.ts","src/designer/radio-selector.ts",
                        "src/core/document-identity.ts","src/core/menu-placement.ts","src/core/standard-menu-parts.ts","src/core/display-settings.ts","src/core/mouse-settings.ts",
                        "src/core/setting-assignments.ts","resources/catalogue/mouse-settings.json","src/core/menu-helper.ts",
                        "resources/catalogue/controller-settings.json","src/core/controller-settings.ts",
                        "resources/catalogue/graphics-settings.json","src/core/graphics-settings.ts",
                        "resources/catalogue/keyboard-controls.json","src/core/keyboard-controls.ts",
                        "resources/catalogue/skin-setup.json","src/core/skin-setup.ts",
                        "src/core/segmented-slider.ts","src/core/setting-value-captions.ts",
                        "resources/catalogue/setting-value-captions.json",
                        "resources/catalogue/file-slot-layout.json", "resources/catalogue/setting-bars.json",
                        "resources/catalogue/standard-menu-text.json", "resources/catalogue/menu-helper-layout.json")

PRODUCT_SUITES = (
    Suite("graphics-settings", "Graphics setting providers, deferred samples, capability limits and reset",
          "tests/integration/graphics-settings.test.mjs", ("resources/catalogue/graphics-settings.json", "src/core/graphics-settings.ts",
          "resources/catalogue/wasm-menus.json","src/core/menu-helper.ts")),
    Suite("keyboard-controls", "Keyboard table layouts, focus, sentinels and isolated device bindings",
          "tests/integration/keyboard-controls.test.mjs", ("resources/catalogue/keyboard-controls.json", "src/core/keyboard-controls.ts")),
    Suite("inspector-presentation", "Inspector assignments, eligible owners and state controls",
          "tests/integration/test_requirement_discovery.py",
          ("tools/inspector_presentation.py", "resources/catalogue/inspector-presentation.json")),
    Suite("engine-evidence", "Retained captures and pinned engine sources",
          "tests/integration/test_engine_evidence.py", ("tools/engine_evidence.py", "tools/candidate.py", "tools/asset_base.py",
          "tests/e2e/embedded-engine.mjs", "tests/e2e/embedded-main-menu.mjs", "tests/e2e/caption-fallback-fixture.py")),
    Suite("splash-asset-index", "PC splash dictionaries, palette bytes and source recovery",
          "tests/integration/splash-assets.test.mjs",
          ("src/studio/main/splash-assets.cjs", "src/core/splash-assets.ts", "tests/integration/splash-assets.test.mjs")),
    Suite("navigation-graph", "Compiled routes, Back rules, dispatch and authored navigation",
          "tests/integration/navigation-graph.test.mjs",
          ("src/core/navigation-graph.ts", "src/core/standard-menu-preview.ts", "src/core/file-slots.ts", *STANDARD_MENU_INPUTS,
           "resources/catalogue/menu-commands.json", "resources/catalogue/menu-navigation-profile.json", "resources/catalogue/wasm-menus.json")),
    Suite("container-presentation", "Resolved layout in the compiled shared presenter",
          "tests/integration/container-layout.test.mjs", ("tools/patches/studio-diagnostics.patch", "src/designer/container-layout.ts",
          "src/designer/container-scene.ts", "src/core/layout-constraints.ts")),
    Suite("layout-constraints", "Independent responsive axes, nested parent geometry and frame sizing",
          "tests/integration/layout-constraints.test.mjs", ("src/core/layout-constraints.ts", "src/designer/container-scene.ts")),
    Suite("authoring-journal", "Revision conflicts, interrupted-file recovery and history validation",
          "tests/integration/test_authoring.py", ("src/services/authoring.py", "src/services/connect.py", "src/services/caption_mode_migration.py",
          "src/services/layout_constraints_migration.py", "src/services/standard_positions.py",
          *STANDARD_MENU_INPUTS)),
    Suite("gxt", "Dictionary encoding, discovery, migration and authoring",
          "tests/integration/test_gxt.py", ("tools/gxt.py", "tools/upgrade_saved_project.py", "src/services/caption_mode_migration.py", "src/services/connect.py")),
    Suite("host-resources", "Read-only loopback manifest, GXT byte ranges and isolation headers",
          "tests/integration/resource-host.test.cjs", ("src/studio/runtime-host/server.cjs", "src/studio/runtime-host/guest/wire.ts",
          "src/studio/runtime-host/guest/boot.ts", "src/core/layout-constraints.ts", "src/core/preview-frame.ts", "resources/catalogue/preview-sizes.json")),
    Suite("workspace-inputs", "Restore typed workspace drafts and validate native service requests",
          "tests/integration/workspace-inputs.test.cjs", ("src/studio/main/workspace.cjs", "src/studio/main/index.cjs",
          "src/studio/main/service-input.cjs", "src/studio/main/preferences-file.cjs", "src/core/workspace-drafts.ts", "src/core/number-format.ts",
          "src/core/outro-stage.ts", "src/core/standard-menu-preview.ts", "src/studio/renderer/documents.tsx",
          "resources/catalogue/outro-paint.json", "src/core/file-slots.ts", "src/core/preview-frame.ts",
          "resources/catalogue/preview-sizes.json", *STANDARD_MENU_INPUTS)),
    Suite("menu-sizing", "Fixed dimensions with pending caption measurements",
          "tests/integration/menu-sizing.test.mjs", ("src/core/menu-document.ts",)),
    Suite("number-drafts", "Strict numeric drafts and bounded layout calculations",
          "tests/integration/number-drafts.test.mjs", ("src/core/number-format.ts",)),
    Suite("colour-channels", "Typed colour limits, units and RGBA conversion",
          "tests/integration/colour-channels.test.mjs", ("src/studio/renderer/components/ui/color-picker.tsx",)),
    Suite("canvas-snapping", "Project grid, guide, spacing and constrained resize targets into the active gesture",
          "tests/integration/canvas-snapping.test.mjs", ("src/designer/canvas-snapping.ts", "src/core/drawing-guides.ts")),
    Suite("canvas-selection-geometry", "Outer caption geometry and projected resize grips",
          "tests/integration/canvas-selection-geometry.test.mjs", ("src/designer/canvas-selection.ts", "src/core/menu-document.ts",
          "src/studio/renderer/canvas-cursor.ts", "src/studio/renderer/styles/rotation-cursor.svg")),
    Suite("canvas-rotation", "Continuous rotation, magnetic detents and screen-space corner hit testing",
          "tests/integration/canvas-rotation.test.mjs", ("src/designer/canvas-rotation.ts",)),
    Suite("texture-validation", "Validate native textures and imported PNG pixels before authoring",
          "tests/integration/test_texture_validation.py", ("tools/installation.py", "src/services/image_resources.py", "src/services/imported_images.py")),
)

SUITES = PRODUCT_SUITES + (
    Suite("focused-acceptance", "Editor acceptance, interrupted runs and retained evidence",
          "tests/integration/test_focused_acceptance.py", ("tools/studio.py", "tools/product_gate.py", "tools/development_evidence.py")),
    Suite("screen-development", "Screen tracking, focused planning and independent progress",
          "tests/integration/test_screen_development.py", ("tools/screen_progress.py", "tools/editor_areas.py", "docs/defects.json")),
    Suite("editor-batch", "Feedback isolation, scheduling and area dependencies",
          "scripts/test_verify_editor_batch.py", ("scripts/verify_editor_batch.py", "tools/editor_evidence.py")),
    Suite("editor-change-impact", "Changed paths and the stopped-area dependency graph",
          "tests/integration/test_editor_change_impact.py", ("tools/editor_evidence.py", "tools/editor_imports.cjs", "scripts/verify_editor_batch.py")),
    Suite("editor-triage", "Historical observations, damaged receipts and failure reports",
          "tests/integration/test_editor_triage.py", ("tools/editor_triage.py",)),
    Suite("service-checks", "Suite discovery, harness failures and verification verdicts",
          "tests/integration/test_service_checks.py", ("tools/service_checks.py",)),
    Suite("project-health", "Host prerequisites, dependency drift and renderer build identity",
          "tests/integration/test_project_health.py", ("tools/project_health.py",)),
)


def unregistered_tests(root):
    registered = {suite.script for suite in SUITES}
    return sorted(p.relative_to(root).as_posix() for folder in ("tests/integration", "scripts")
                  for p in (root / folder).rglob("*") if p.is_file()
                  and (p.match("test_*.py") or p.match("*.test.[cm]js") or p.match("*.test.js"))
                  and p.relative_to(root).as_posix() not in registered)


def read_tail(stream):
    # A failing child can print an entire journal. Only the framework summary
    # is needed here. Capture on disk and bound the diagnostic reader's memory.
    size = stream.seek(0, 2)
    stream.seek(max(0, size - 64 * 1024))
    return stream.read().decode("utf-8", errors="replace")


def verdict(suite, code, stdout, stderr, root):
    if suite.script.endswith(".py"):
        summary = re.search(r"(?m)^Ran (\d+) tests? in [^\r\n]+\s+(OK|FAILED|NO TESTS RAN)(?: \(([^)]+)\))?\s*\Z", stderr)
        count = int(summary[1]) if summary else None
        incomplete = bool(summary and summary[3])
        succeeded = bool(summary and summary[2] == "OK")
    else:
        # Tests can print arbitrary comments. Use only the TAP footer emitted
        # by Node, and exclude the synthetic file test for an empty module.
        footer = re.search(r"(?m)^1\.\.\d+\r?\n# tests (\d+)\r?\n# suites \d+\r?\n# pass (\d+)\r?\n"
                           r"# fail (\d+)\r?\n# cancelled (\d+)\r?\n# skipped (\d+)\r?\n# todo (\d+)\r?\n"
                           r"# duration_ms [\d.]+\s*\Z", stdout)
        count = int(footer[1]) if footer else None
        incomplete = bool(footer and any(int(n) for n in footer.group(4, 5, 6)))
        succeeded = bool(footer and int(footer[3]) == 0 and int(footer[2]) == count)
        if count == 1:
            # Node escapes Windows separators in TAP and may use a relative path.
            names = re.findall(r"(?m)^ok 1 - ([^\r\n]+)\r?$", stdout)
            script = Path(suite.script).as_posix().replace("\\", "/")
            if names and names[-1].replace("\\\\", "/").replace("\\", "/") in {script, (root / script).as_posix()}:
                count = 0
    if count == 0:
        return "BLOCKED", "CHECK_NO_TESTS", count
    if code:
        return "FAIL", "CHECK_PROCESS_FAILED", count
    if count is None:
        return "BLOCKED", "CHECK_SUMMARY_MISSING", None
    if incomplete:
        return "BLOCKED", "CHECK_INCOMPLETE", count
    if not succeeded:
        return "FAIL", "CHECK_FRAMEWORK_FAILED", count
    return "PASS", "CHECK_PASSED", count


ACTIONS = {
    "CHECK_NO_TESTS": "Restore test discovery and rerun this suite.",
    "CHECK_PROCESS_FAILED": "Run the reproduction command and inspect its first failure.",
    "CHECK_SUMMARY_MISSING": "Check the framework entry point and its final test summary.",
    "CHECK_INCOMPLETE": "Inspect skipped, cancelled, expected-failure or pending tests and their prerequisites.",
    "CHECK_FRAMEWORK_FAILED": "Inspect the failing test and the framework exit status.",
    "CHECK_LAUNCH_FAILED": "Check access to the suite executable and workspace.",
    "CHECK_SCRIPT_MISSING": "Restore the registered test file or reconcile its registration.",
    "CHECK_TIMEOUT": "Run the suite alone to locate the operation that stopped progressing.",
}


def failure_location(suite, root, stdout, stderr):
    # Only publish reviewed filenames and numeric line numbers. Free-form
    # exceptions and assertion values can contain user paths or journal data.
    allowed = {str((root / site).absolute()).replace("\\", "/").casefold(): site
               for site in (suite.script, *suite.sites)}
    if suite.script.endswith(".py"):
        trace = stderr.partition("Traceback (most recent call last):")[2].split("\n====", 1)[0]
        frames = reversed(re.findall(r'File "([^"\n]+)", line (\d{1,8})', trace))
    else:
        frames = re.findall(r"(?m)^\s*location: ['\"]([^\r\n]+?):(\d{1,8}):\d+['\"]", stdout)
    for path, line in frames:
        site = allowed.get(path.replace("\\\\", "/").replace("\\", "/").casefold())
        if site:
            return {"file": site, "line": int(line)}
    return None


def run_suite(suite, root=ROOT, timeout=900):
    start = time.monotonic()
    code = count = None
    location = None
    status, reason = "BLOCKED", "CHECK_SCRIPT_MISSING"
    if (root / suite.script).is_file():
        try:
            with tempfile.TemporaryFile() as stdout, tempfile.TemporaryFile() as stderr:
                process = subprocess.run(suite.command(), cwd=root, stdout=stdout, stderr=stderr, timeout=timeout)
                code = process.returncode
                out, err = read_tail(stdout), read_tail(stderr)
                status, reason, count = verdict(suite, code, out, err, root)
                if status == "FAIL":
                    location = failure_location(suite, root, out, err)
        except subprocess.TimeoutExpired:
            reason = "CHECK_TIMEOUT"
        except OSError:
            reason = "CHECK_LAUNCH_FAILED"
    report = dict(suite=suite.name, status=status, id=reason, tests=count, exitCode=code,
                  seconds=round(time.monotonic() - start, 3), script=suite.script)
    if status != "PASS":
        report.update(nextAction=ACTIONS[reason], reproduce=suite.reproduction())
        if location:
            report["location"] = location
    return report


def service_results(suites=PRODUCT_SUITES):
    # Distinct child processes, private temporary journals, read-only retail.
    with ThreadPoolExecutor(max_workers=min(8, len(suites))) as pool:
        return list(zip(suites, pool.map(run_suite, suites)))


def check(names, json_output=False, list_only=False):
    suites = tuple(s for s in SUITES if not names or s.name in names)
    missing = unregistered_tests(ROOT) if not names else []
    if list_only:
        rows = [dict(suite=s.name, script=s.script, description=s.description) for s in suites]
    else:
        rows = [result for _, result in service_results(suites)]
    if json_output:
        print(json.dumps(dict(schema=1, mode="list" if list_only else "check",
                              suites=rows, unregisteredTests=missing), ensure_ascii=True))
    else:
        for row in rows:
            if list_only:
                print(row["suite"], row["script"], row["description"], sep="  ")
            else:
                count = row["tests"] if row["tests"] is not None else "unknown"
                unit = "test" if count == 1 else "tests"
                print(f"{row['status']:7} {row['suite']}  {count} {unit}  {row['seconds']:.3f}s")
                if "nextAction" in row:
                    if frame := row.get("location"):
                        print(f"  {frame['file']}:{frame['line']}")
                    print(f"  {row['id']}  {row['nextAction']}\n  " + " ".join(row["reproduce"]))
        for script in missing:
            print("BLOCKED  CHECK_UNREGISTERED_TEST", json.dumps(script))
    return int(bool(missing) or any(row.get("status", "PASS") != "PASS" for row in rows))
