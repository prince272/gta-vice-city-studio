"""Content identities and retained execution evidence for stopped Windows Studio."""
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import ctypes
import locale
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path

from candidate import export_only_input, tree
from delivery_receipts import Decisions, file_proof, retained as retained_files
from editor_areas import (SCREEN_AUTHORED_AREAS, SCREEN_EDITOR_REQUIREMENTS,
                          SHARED_SCREEN_EDITOR_REQUIREMENTS, screen_editor_areas)
from engine_evidence import run_context, source_identity
from installation import digest, inventory
from protected_inputs import player_state
from requirement_stages import targets
from screen_progress import defect_regression_verified
from storage import ROOT, STATE


# A computed import can start with a quote (e.g. './' + name). Only a
# complete literal argument can be narrowed by its spelling in the source.
COMPUTED_IMPORT = re.compile(r"""\b(?:import|require)\s*\((?!\s*(?:"[^"\\\n]*"|'[^'\\\n]*')\s*[,)])""")
JS_EXTENSIONS = {".js", ".cjs", ".mjs", ".jsx", ".ts", ".cts", ".mts", ".tsx"}


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def files_in(root):
    return (p for p in root.rglob("*") if p.is_file() and "__pycache__" not in p.parts)


def runtime_package_closure(modules):
    packages = set()
    pending = [modules / name for name in ("electron", "playwright", "playwright-core", "pino", "@babel/parser")]
    while pending:
        package = pending.pop()
        if package in packages:
            continue
        packages.add(package)
        meta = json.loads((package / "package.json").read_bytes())
        optional = set(meta.get("optionalDependencies", {}))
        peers = meta.get("peerDependencies", {})
        optional.update(name for name in peers if meta.get("peerDependenciesMeta", {}).get(name, {}).get("optional"))
        for name in set(meta.get("dependencies", {})) | set(peers) | optional:
            locations = [folder / "node_modules" / name for folder in (package, *package.parents)
                         if folder == ROOT or ROOT in folder.parents]
            found = next((p for p in locations if (p / "package.json").is_file()), None)
            if found:
                pending.append(found)
            elif name not in optional:
                raise ValueError("Missing installed runtime dependency " + name)
    return packages


def runtime_packages():
    # Vite build-time packages are represented by the verified emitted bytes.
    modules = ROOT / "node_modules"
    try:
        packages = runtime_package_closure(modules)
    except (OSError, ValueError):
        return files_in(modules)
    # Scan executable syntax. Assertion messages and comments can contain
    # import examples or a quoted "from" followed by string concatenation.
    scripts = [str(p) for folder in ("src/studio/main", "src/studio/preload", "src/studio/runtime-host", "tests/e2e")
               for p in files_in(ROOT / folder) if p.suffix.lower() in JS_EXTENSIONS
               and not p.is_relative_to(ROOT / "src/studio/runtime-host/guest")]
    try:
        scan = subprocess.run(["node", Path(__file__).with_name("editor_imports.cjs")],
                              input=json.dumps(scripts).encode(), cwd=ROOT, capture_output=True, check=True, timeout=30)
        names = json.loads(scan.stdout)
    except (OSError, subprocess.SubprocessError, ValueError):
        return files_in(modules)
    if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
        return files_in(modules)
    for name in names:
        parts = name.split("/")
        package = modules.joinpath(*parts[:2 if name.startswith("@") else 1])
        if package not in packages:
            return files_in(modules)  # Unreviewed package and its closure.
    return {p for folder in packages for p in files_in(folder)}


# Each of these journeys reads QA resources and connects only to a fresh
# caption-fallback-fixture lease. verify_editor checks the path at every
# Connect Game, including reconnects. Unreviewed journeys use both journals.
LEASED_AREAS = frozenset({
    "document-insertion",
    "game-map", "legacy-menu-design", "graphics-settings",
    "radio-selector",
    "mouse-settings",
    "controller-setup", "keyboard-controls", "ordinary-menu-focus",
    "persistence-recovery", "menu-item-typography",
    "shared-definition-names", "shared-definition-uses",
    "main-menu-editor-names", "main-menu-editor-locks",
    "main-menu-editor-visibility", "main-menu-inherited-locks",
    "main-menu-selection-navigation", "main-menu-selection-button-style", "main-menu-selection-caption-content",
    "main-menu-parent-options", "main-menu-visual-order-options", "main-menu-selection-parent", "main-menu-selection-order",
    "linked-caption-modes", "studio-tabs", "main-menu-source", "design-text-density",
    "caption-upgrade", "game-language", "element-accessibility", "previous-screen-language", "screen-discovery", "stock-control-inventory", "main-menu-stock-controls", "tree-selection",
    "inspector-appearance-measures", "inspector-visual-pickers", "inspector-stroke", "main-menu-owned-parts", "inspector-selection-colours", "shared-frame-design",
    "shared-caption-typography", "shared-caption-metrics", "shared-caption-layout", "shared-caption-font-hit", "shared-caption-effects",
    "shared-heading-passes", "shared-caption-font-variants", "shared-image-design", "shared-image-cursor-parts", "shared-cursor-shadow-offsets", "main-menu-image-geometry", "cursor-flip-recovery", "image-visibility-recovery", "main-menu-image-layout",
    "main-menu-imported-images", "main-menu-image-resources", "main-menu-selection-transforms", "main-menu-gesture-settlement",
    "main-menu-containers", "main-menu-button", "main-menu-frames", "main-menu-highlight", "main-menu-visual-conditions",
    "authored-visual-conditions",
    "main-menu-container-surface", "shared-container-design", "container-size-limits", "caption-anchors", "caption-transforms", "backdrop-transforms", "backdrop-anchors", "backdrop-size", "backdrop-padding", "backdrop-overflow", "background-position", "linked-image-precision", "shared-caption-position", "shared-caption-size", "shared-caption-content", "source-part-styles", "shared-backdrop-layout", "shared-highlight-paint", "main-menu-clipboard", "main-menu-delete", "selection-duplicate", "visual-command", "previous-screen-typography", "font-uses", "dictionary-assets", "splash-assets", "outro-stage", "source-asset-uses", "outro-paint", "outro-image", "stage-asset-use", "file-progress", "file-status-paint", "visual-actions", "canvas-selection", "clipped-visual-focus", "tree-commands", "reusable-insertion", "document-transition", "navigation-map", "design-navigation-targets", "confirmation-design", "caption-ink", "source-names", "standard-menu-typography", "assets-search", "main-menu-screen-journey", "image-size", "caption-size-limits", "container-flow", "shared-caption-padding", "caption-overflow", "button-artwork-size", "button-artwork-sampling", "button-artwork-uv", "button-artwork-layout", "button-artwork-mask", "button-artwork-composition",
})


def journal_environments(host):
    qa = tree(files_in(ROOT / "out/qa-installation/.vice-city-studio"))
    retail = tree(files_in(ROOT / "game-data/.vice-city-studio"))
    return {"lease": fingerprint([host, qa]), "full": fingerprint([host, qa, retail])}


def checked_installation_identity():
    baseline = json.loads((STATE / "installation.json").read_bytes())
    for folder in ("game-data", "out/qa-installation"):
        actual = inventory(ROOT / folder)
        if actual["sha256"] != baseline["sha256"] or actual["entries"] != baseline["entries"]:
            raise ValueError(f"{folder} differs from the protected resource baseline")
    return baseline["sha256"]


def editor_environment():
    """Sample real external inputs once per planning/execution boundary."""
    engine = json.loads((STATE / "engine-build.json").read_bytes())
    # Git subprocesses and resource hashing read independent inputs. Every
    # boundary still waits for both full inventories and the live source check.
    with ThreadPoolExecutor(max_workers=2) as readers:
        source = readers.submit(source_identity, engine)
        installation = readers.submit(checked_installation_identity)
        modules = tree(runtime_packages())
        host = run_context("", source.result())
        host["installation"] = installation.result()
    host.update(machine=socket.gethostname(), nodeExecutable=digest(Path(shutil.which("node"))),
                pythonExecutable=digest(Path(sys.executable)), player=player_state(),
                modules=modules)
    import winreg
    settings = {}
    for subkey, names in (
            (r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", ("AppsUseLightTheme", "SystemUsesLightTheme")),
            (r"Software\Microsoft\Accessibility", ("TextScaleFactor",)),
            (r"Control Panel\Accessibility\HighContrast", ("Flags", "High Contrast Scheme"))):
        for name in names:
            try:
                with winreg.OpenKey(winreg.HKEY_CURRENT_USER, subkey) as key:
                    settings[name] = winreg.QueryValueEx(key, name)[0]
            except FileNotFoundError:
                settings[name] = None
    host.update(appearance=settings, locale=locale.getlocale(), language=ctypes.windll.kernel32.GetUserDefaultUILanguage(),
                shellFonts={p.name: digest(p) for p in (Path(os.environ["SystemRoot"])/"Fonts").glob("segoe*.ttf")})
    host["overrides"] = fingerprint({k: v for k, v in os.environ.items()
                                    if k.startswith(("STUDIO_", "ELECTRON_", "PLAYWRIGHT_", "NODE_", "PYTHON"))})
    return journal_environments(host)


SHARED_DIRS = ("src", "tools", "scripts", "resources", "tests/fixtures", "out/studio-build/renderer")
GUEST_DIR = "src/studio/runtime-host/guest"
SHARED_FILES = ("Prompt.md", "package.json", "package-lock.json", "tsconfig.json", "components.json", "build/icon.ico",
                "vite.config.ts", "docs/local-state/installation.json", "docs/local-state/catalogue-build.json",
                "out/game-builds/wasm-release/src/studio-design.wasm", "out/game-builds/wasm-release/src/studio-design.mjs")
BANK_SAMPLER = "tools/bank_font_fixture.py"
# Data-only registrations bind each area's own assertions below. The remaining
# readers operate on finished observations, and never run inside a journey.
OFFLINE_FILES = {"tools/editor_areas.py", "tools/product_gate.py", "tools/screen_inventory.py",
                 "tools/screen_owners.mjs", "tools/screen_progress.py",
                 "tools/control_contracts.py", "tools/control_indirect.py", "tools/control_inventory.py",
                 "tools/control_journeys.py", "tools/control_sites.cjs", "tools/control_sources.py",
                 "tools/editor_triage.py", "scripts/profile_editor_run.py", "scripts/test_verify_editor_batch.py"}


def area_test_files(areas):
    """Resolve the test entries used by each area, including transitive helper references."""
    entries = {ROOT / script for script, _ in areas.values()}
    # Standalone product journeys and the shared JS helpers are traversed
    # by reference. New/unreviewed support files stay in the common inputs.
    known_scripts = ("embedded-engine.mjs", "embedded-main-menu.mjs", "window-caption.mjs", "window-layout.mjs",
                     "stock-control-inventory.mjs", "menu-source-owners.mjs", "name-composition.mjs", "field-validation.mjs",
                     "geometry-field-journeys.mjs", "resource-typography-fixture.mjs", "authored-dictionary.mjs",
                     "main-menu-owners.mjs", "main-menu-rows.mjs", "main-menu-names.mjs",
                     "main-menu-locks.mjs", "document-close.mjs", "element-search.mjs", "element-row-geometry.mjs",
                     "element-hierarchy.mjs", "element-accessibility.ps1",
                     "clipboard-lease.py", "native_caption.py", "warm_inputs.py", "folder_picker.py",
                     "hold-dictionary.py")
    entries.update(p for name in known_scripts if (p := ROOT / "tests/e2e" / name).is_file())
    helpers = set(files_in(ROOT / "tests/e2e")) - entries
    helper_extensions = JS_EXTENSIONS | {".py", ".ps1"}
    helpers_text = "\n".join(p.read_text(encoding="utf-8") for p in helpers if p.suffix in helper_extensions)
    sources = {p: p.read_text(encoding="utf-8") for p in entries}

    def linked_scripts(text):
        if COMPUTED_IMPORT.search(text):
            return entries
        return {p for p in entries if p.name in text}

    dependencies = {p: linked_scripts(source) for p, source in sources.items()}
    common_entries = linked_scripts(helpers_text)
    selected_files = {}
    for name, (script, _) in areas.items():
        selected = set()
        pending = [ROOT / script, *common_entries]
        while pending:
            path = pending.pop()
            if path not in selected:
                selected.add(path)
                pending.extend(dependencies[path] - selected)
        references = helpers_text + "".join(sources[p] for p in selected)
        if Path(BANK_SAMPLER).name in references or name == "studio-font-recovery":
            selected.add(ROOT / BANK_SAMPLER)
        selected_files[name] = selected
    return helpers, entries, selected_files


def area_identities(areas, environment):
    guest = ROOT / GUEST_DIR
    offline = {ROOT / name for name in OFFLINE_FILES | {BANK_SAMPLER}}
    shared = [p for folder in SHARED_DIRS for p in files_in(ROOT / folder)
              if not p.is_relative_to(guest) and p not in offline and not export_only_input(p.relative_to(ROOT))]
    shared.extend(ROOT / name for name in SHARED_FILES)
    helpers, _, selected_files = area_test_files(areas)
    common = tree([*shared, *helpers])
    results = {}
    for name, (script, assertions) in areas.items():
        inputs = environment["lease" if name in LEASED_AREAS else "full"]
        results[name] = fingerprint([common, inputs, name, script, assertions, tree(selected_files[name])])
    return results


def working_tree_changes(root):
    """Include index, working copy, deletions and untracked files. Keep Git filenames intact."""
    names = set()
    for args in (("diff", "--cached", "--name-only", "--no-renames"),
                 ("diff", "--name-only", "--no-renames"),
                 ("ls-files", "--others", "--exclude-standard")):
        output = subprocess.run(["git", "--no-optional-locks", *args, "-z", "--"], cwd=root,
                                check=True, capture_output=True).stdout
        names.update(os.fsdecode(name) for name in output.split(b"\0") if name)
    return sorted(names)


def changed_editor_areas(areas, names):
    """Recommend stopped areas from filenames without sampling installed resources or opening receipts."""
    paths = set()
    for name in names:
        path = Path(name)
        if path.anchor or ".." in path.parts or not path.parts:
            raise ValueError("Expected a file path relative to the repository root.")
        paths.add(path.as_posix())
    selected = set()
    changes = []
    test_files = None
    for name in sorted(paths):
        relative = Path(name)
        path = ROOT / relative
        matches = None  # A shared or unclassified input requires the entire inventory.
        if relative == Path(BANK_SAMPLER) or relative.is_relative_to("tests/e2e"):
            try:
                if test_files is None:
                    test_files = area_test_files(areas)
                _, entries, by_area = test_files
                if path in entries or relative == Path(BANK_SAMPLER):
                    matches = sorted(n for n, inputs in by_area.items() if path in inputs)
                    reason = "Entry or referenced helper"
                else:
                    reason = "Shared or unregistered editor fixture"
            except FileNotFoundError:
                reason = "Missing editor input requires registration review"
        elif export_only_input(relative):
            reason, matches = "Independent Web ZIP verification input", []
        elif relative in (Path("tools/editor_areas.py"), Path("docs/coverage.json")):
            reason = "Review changed requirement or area registrations"
        elif relative.is_relative_to(GUEST_DIR) or relative == Path("vite.guest.config.ts"):
            reason, matches = "Gameplay guest", []
        elif relative in map(Path, OFFLINE_FILES):
            reason, matches = "Offline tool", []
        elif relative in map(Path, SHARED_FILES) or any(relative.is_relative_to(folder) for folder in SHARED_DIRS):
            reason = "Shared stopped-editor input"
        elif relative.is_relative_to("tests/integration") or relative.is_relative_to("tests/unit") or path.suffix.lower() == ".md":
            reason, matches = "Outside stopped-editor execution", []
        else:
            reason = "Unclassified input requires full inventory review"
        selected.update(areas if matches is None else matches)
        changes.append(dict(path=name, reason=reason, areas="all" if matches is None else matches))
    return dict(scope="stopped-editor-change-impact", verification="NOT RUN",
                areas=sorted(selected), changes=changes)


CLEANUP_ERRORS = ("cleanupError", "leaseError", "closeError", "recoveryError", "clipboardError")


def stopped_observation_passed(observed):
    return (isinstance(observed, dict) and observed.get("outcome") == "Passed"
            and type(observed.get("gameplaySessionsStarted")) is int and observed["gameplaySessionsStarted"] == 0
            and not any(observed.get(key) for key in ("error", "failure", "fixtureError", *CLEANUP_ERRORS)))


def authored_checkpoint(evidence, observed, screen, installation):
    """Validate the saved journals observed by a registered stopped Design journey."""
    authored = observed.get("authored")
    if (not isinstance(authored, dict) or authored.get("screen") != screen
            or authored.get("assets") != fingerprint([]) or not re.fullmatch(r"[a-f0-9]{64}", installation or "")):
        return None
    result = {"resources": {"installation": installation, "assets": authored["assets"]}}
    try:
        for kind in ("edited", "restored"):
            checkpoint = authored[kind]
            name = f"authored-{kind}.json"
            path = evidence.parent / name
            if checkpoint.get("file") != name or path != path.resolve():
                return None
            raw = path.read_bytes()
            if hashlib.sha256(raw).hexdigest() != checkpoint["sha256"]:
                return None
            journal = json.loads(raw)
            for revision in ("revision", "runtimeRevision"):
                if type(journal[revision]) is not int or journal[revision] < 0 or journal[revision] != checkpoint[revision]:
                    return None
            if (journal["runtimeRevision"] > journal["revision"] or journal["base"] != checkpoint["base"]
                    or not re.fullmatch(r"[a-f0-9]{64}", journal["base"])):
                return None
            result[kind] = {**file_proof(ROOT, path), **{key: journal[key] for key in ("revision", "runtimeRevision", "base")}}
        if (result["edited"]["base"] != result["restored"]["base"]
                or result["edited"]["runtimeRevision"] >= result["restored"]["runtimeRevision"]):
            return None
        return result
    except (OSError, AttributeError, KeyError, TypeError, ValueError):
        return None


def retained_pass_contents(evidence, receipt, observed):
    """Check decoded evidence after the caller binds its digest and archived receipt."""
    if (receipt.get("outcome") != "Passed" or receipt.get("runnerError")
            or not receipt.get("candidate") or not receipt.get("dependencies")
            or type(receipt.get("exitCode")) is not int or receipt["exitCode"] != 0
            or not receipt.get("playerBefore") or receipt["playerBefore"] != receipt.get("playerAfter")
            or type(receipt.get("gameplaySessionsStarted")) is not int or receipt["gameplaySessionsStarted"] != 0
            or not isinstance(receipt.get("captures"), dict) or not stopped_observation_passed(observed)):
        return False
    for filename, sha in receipt["captures"].items():
        if Path(filename).name != filename or ":" in filename or not filename.lower().endswith(".png"):
            return False
        capture = evidence.parent / filename
        if capture.resolve() != capture or not capture.is_file() or digest(capture) != sha:
            return False
    if authored := receipt.get("authored"):
        if authored != authored_checkpoint(evidence, observed, receipt.get("authoredScreen"), receipt.get("installation")):
            return False
    return True


def retained(root, name, receipt):
    if not isinstance(receipt, dict) or receipt.get("outcome") != "Passed":
        return False
    try:
        root = root.resolve()
        evidence = root / receipt["evidence"]
        archive = evidence.with_suffix(".receipt.json")
        if (not evidence.is_relative_to(root / "out/test-runs/editor-only") or evidence.resolve() != evidence
                or evidence.name != name + ".json" or archive.resolve() != archive):
            return False
        archived = json.loads(archive.read_bytes())
        if archived != receipt:
            return False
        raw = evidence.read_bytes()
        return hashlib.sha256(raw).hexdigest() == receipt["sha256"] and retained_pass_contents(evidence, receipt, json.loads(raw))
    except (KeyError, ValueError, TypeError, OSError, RuntimeError):
        return False


def binding_id(binding):
    return tuple(binding.get(key) for key in ("owner", "field", "state", "scope"))


def binding_requirement(binding):
    return binding.get("requirement") or "A/field/" + binding["field"]


def editor_mapping(key, coverage, registry, *, screen=None, areas=()):
    """Resolve a complete executable mapping for one reviewed editor obligation."""
    value = coverage["requirements"].get(key, {}).get("editorAcceptance", {})
    scoped = value.get("screens", {})
    mapping = scoped.get(screen, value)
    required = mapping.get("requiredAreas", ())
    if (mapping.get("mapping") != "Complete" or not isinstance(required, (tuple, list)) or not required
            or not all(isinstance(area, str) for area in required)
            or len(set(required)) != len(required) or mapping.get("assertions") != coverage.get("specification")
            or any(area not in registry or key[2:] not in registry[area][1] for area in required)
            or screen is not None and not set(required).issubset(areas)):
        return ()
    return tuple(required)


def editor_assessment(screen, registry, snapshot, defects):
    """Evaluate formal editor obligations for the selected screen and its prerequisites."""
    identity = screen["id"]
    rows, coverage, exact, root = (snapshot[key] for key in ("rows", "coverage", "exact", "root"))
    shared = set(SHARED_SCREEN_EDITOR_REQUIREMENTS)
    bindings = screen.get("bindings", [])
    owners = screen.get("owners", [])
    ids = [binding_id(binding) for binding in bindings]
    if len(set(ids)) != len(ids) or len({owner["id"] for owner in owners}) != len(owners):
        raise ValueError(f"Duplicate editor obligation on {identity}")
    areas = screen_editor_areas(identity, registry, coverage)
    bound = {binding_requirement(binding) for binding in bindings}
    bound.update(owner["family"] for owner in owners if owner.get("family"))
    registered = {"A/" + requirement for area in areas for requirement in registry[area][1]}
    # Shared journeys can also include observations of other screen declarations.
    # Keep the selected declaration and retain the others for their own scope.
    registered = {key for key in registered if not re.fullmatch(r"`[A-Z][A-Z0-9_]+`", rows.get(key, {}).get("name", ""))}
    reviewed = {key for key, row in coverage["requirements"].items()
                if identity in row.get("editorAcceptance", {}).get("screens", {})}
    local = bound | registered | reviewed | set(screen.get("sourceRequirements", ())) | set(SCREEN_EDITOR_REQUIREMENTS.get(identity, ()))
    parent_ids = local | shared
    area_proofs = {}
    for area in areas:
        receipt = exact.get(area, {})
        if receipt.get("verificationMode") != "acceptance":
            continue
        evidence = root / receipt["evidence"]
        archive = evidence.with_suffix(".receipt.json")
        try:
            observation = file_proof(root, evidence)
            if (observation["sha256"] == receipt["sha256"] and json.loads(archive.read_bytes()) == receipt
                    and evidence == evidence.resolve() and archive == archive.resolve()):
                area_proofs[area] = dict(observation=observation, receipt=file_proof(root, archive),
                                        candidate=receipt["candidate"], dependencies=receipt["dependencies"])
        except (KeyError, OSError, ValueError):
            continue
    requirements = {}
    for key in sorted(parent_ids):
        row = rows.get(key)
        if row is not None and "editor" not in targets(key, row):
            continue
        mapped = editor_mapping(key, coverage, registry, screen=identity, areas=areas)
        obligation = f"editor/{identity}/{key}"
        requirements[obligation] = dict(original=key, scope="shared prerequisite" if key in shared else "screen",
                                       host="stopped Windows Studio", areas=mapped,
                                       verified=bool(row is not None and not row.get("stageReviewRequired") and mapped
                                                     and all(area in area_proofs for area in mapped)))
    local_defects = [defect["id"] for defect in defects if defect["screen"] == identity and
                     not defect_regression_verified(defect, area_proofs)]
    evidence_refs = {(proof["observation"]["path"], proof["candidate"], proof["observation"]["sha256"])
                     for proof in area_proofs.values()}
    binding_blockers = []
    for id_, binding in zip(ids, bindings, strict=True):
        journey = binding.get("editorJourney", {})
        observations = journey.get("receipts", [])
        observed = [tuple(receipt.get(key) for key in ("path", "candidate", "sha256")) for receipt in observations]
        if (binding.get("editorImplementation") != "Implemented" or binding.get("editorVerification") != "Passed"
                or not binding.get("validatedDevelopmentEvidence") or binding_requirement(binding) not in rows
                or journey.get("pending") or journey.get("optionsPending") or journey.get("listingPending")
                or not observed or any(ref not in evidence_refs for ref in observed)):
            binding_blockers.append(id_)
    checkpoint_area = SCREEN_AUTHORED_AREAS.get(identity)
    authored = exact.get(checkpoint_area, {}).get("authored") if checkpoint_area in area_proofs else None
    missing_areas = sorted(set(areas) - area_proofs.keys())
    pending = [item["original"] for item in requirements.values() if not item["verified"]]
    blockers = []
    if screen.get("applicability") != "Applicable" or not screen.get("inventoryComplete"):
        blockers.append("Complete the source-screen and owner applicability review.")
    if not owners or not bindings or not areas or not requirements:
        blockers.append("Register the nonempty inventory, owner bindings, assertions and stopped-editor journeys.")
    if pending:
        blockers.append(f"Resolve {len(pending)} scoped requirements with missing mappings or formal observations.")
    if binding_blockers:
        blockers.append(f"Verify {len(binding_blockers)} remaining owner/property/state/scope bindings.")
    if missing_areas:
        blockers.append(f"Complete {len(missing_areas)} formal stopped-editor journeys.")
    if local_defects:
        blockers.append("Verify the required regressions for " + ", ".join(sorted(local_defects)) + ".")
    if not authored:
        blockers.append("Retain the accepted edited and restored Design revisions and their effective resources.")
    if snapshot.get("environmentError"):
        blockers.append("Validate the current stopped-editor environment: " + snapshot["environmentError"])
    inputs = fingerprint(dict(inventory=screen.get("inventoryFingerprint"), candidate=snapshot.get("candidate"),
                              specification=snapshot.get("specification"), requirements=requirements, areas=area_proofs,
                              authored=authored))
    artifacts = [proof[kind] for proof in area_proofs.values() for kind in ("receipt", "observation")]
    if authored:
        artifacts.extend({key: authored[kind][key] for key in ("path", "sha256")} for kind in ("edited", "restored"))
    return dict(status="Incomplete" if blockers else "Ready", blockers=blockers, requirements=requirements,
                originalRequirements=[item["original"] for item in requirements.values()],
                areas=list(areas), areaProofs=area_proofs, missingAreas=missing_areas, authored=authored, inputs=inputs,
                bindingBlockers=binding_blockers, pendingRequirements=pending, defects=local_defects, artifacts=artifacts)


def screen_editor_acceptance(screen, registry, snapshot, defects):
    if screen.get("applicability") == "Not Applicable" and screen.get("applicationReason"):
        return dict(status="Not Applicable", blockers=[screen["applicationReason"]], requirements={}, areas=[], authored=None)
    assessment = editor_assessment(screen, registry, snapshot, defects)
    decision = Decisions(snapshot["root"], snapshot["state"]).read("editor", screen["id"])
    if decision.get("status") == "Verified":
        if (assessment["status"] == "Ready" and decision.get("inputs") == assessment["inputs"]
                and decision.get("candidate") == snapshot.get("candidate")
                and decision.get("specification") == snapshot.get("specification")
                and decision.get("host") == "stopped Windows Studio"
                and type(decision.get("gameplaySessionsStarted")) is int and decision["gameplaySessionsStarted"] == 0
                and decision.get("requirements") == list(assessment["requirements"])
                and decision.get("areaProofs") == assessment["areaProofs"]
                and decision.get("authored") == assessment["authored"] and decision.get("artifacts") == assessment["artifacts"]
                and retained_files(snapshot["root"], assessment["artifacts"])):
            return dict(assessment, status="Verified", identity=decision["identity"])
        return dict(assessment, status="Stale", blockers=["A formal editor receipt or its inputs changed.", *assessment["blockers"]])
    if decision.get("status") in {"Failed", "In Progress", "Stale"}:
        assessment["status"] = decision["status"]
        if decision["status"] == "Stale":
            assessment["blockers"].insert(0, "The current formal editor receipt is missing or invalid.")
    return assessment


@contextmanager
def desktop_owner():
    """All verifier entry points/worktrees contend for this user's desktop."""
    import msvcrt
    path = Path(os.environ["LOCALAPPDATA"]) / "Vice City Studio" / "verification.lock"
    path.parent.mkdir(exist_ok=True, parents=True)
    with path.open("a+b") as stream:
        stream.seek(0)
        try:
            msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            raise SystemExit("Another verifier owns the Vice City Studio desktop. Use --plan or wait for the current run to finish.")
        yield
