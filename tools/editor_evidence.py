"""Content identities and retained execution evidence for stopped Windows Studio."""
import hashlib
import json
import os
import re
import shutil
import socket
import sys
import ctypes
import locale
from contextlib import contextmanager
from pathlib import Path

from candidate import tree
from engine_evidence import run_context, source_identity
from installation import digest, inventory
from protected_inputs import player_state
from storage import ROOT, STATE


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def files_in(root):
    return (p for p in root.rglob("*") if p.is_file() and "__pycache__" not in p.parts)


def runtime_packages():
    # Vite build-time packages are represented by the verified emitted bytes.
    # Include installed production packages and the native automation runtime.
    modules = ROOT / "node_modules"
    packages = {modules / name for name in ("electron", "playwright", "playwright-core")}
    pending = [modules / "pino"]
    while pending:
        package = pending.pop()
        if package in packages:
            continue
        packages.add(package)
        meta = json.loads((package / "package.json").read_bytes())
        for name in set(meta.get("dependencies", {})) | set(meta.get("optionalDependencies", {})):
            locations = [folder / "node_modules" / name for folder in (package, *package.parents)
                         if folder == ROOT or ROOT in folder.parents]
            found = next((p for p in locations if (p / "package.json").is_file()), None)
            if found:
                pending.append(found)
            elif name not in meta.get("optionalDependencies", {}):
                raise ValueError("Missing installed runtime dependency " + name)
    # A new bare package import in a host or test expands the input set.
    pattern = re.compile(r"""(?:from\s+|(?:import|require)\(\s*)["']([^"']+)["']""")
    for folder in ("src/studio/main", "src/studio/preload", "src/studio/runtime-host", "tests/e2e"):
        for p in files_in(ROOT / folder):
            if p.suffix not in {".cjs", ".mjs"}:
                continue
            for name in pattern.findall(p.read_text(encoding="utf-8")):
                if name.startswith((".", "node:")):
                    continue
                parts = name.split("/")
                package = modules.joinpath(*parts[:2 if name.startswith("@") else 1])
                if package not in packages:
                    return files_in(modules)  # Unreviewed dev dependency and its closure.
    return {p for folder in packages for p in files_in(folder)}


# Each of these journeys reads QA resources and connects only to a fresh
# caption-fallback-fixture lease. verify_editor checks the path at every
# Connect Game, including reconnects. Unreviewed journeys use both journals.
LEASED_AREAS = frozenset({
    "inspector-appearance-measures", "inspector-visual-pickers", "inspector-stroke", "main-menu-owned-parts", "inspector-selection-colours", "shared-frame-design",
    "shared-caption-typography", "shared-caption-metrics", "shared-caption-layout", "shared-caption-font-hit", "shared-caption-effects",
    "shared-heading-passes", "shared-caption-font-variants", "shared-image-design", "shared-image-cursor-parts", "shared-cursor-shadow-offsets", "main-menu-image-geometry", "cursor-flip-recovery", "image-visibility-recovery", "main-menu-image-layout",
    "main-menu-imported-images", "main-menu-image-resources", "main-menu-selection-transforms",
    "main-menu-containers", "main-menu-button", "main-menu-frames", "main-menu-highlight", "main-menu-visual-conditions",
    "authored-visual-conditions",
    "main-menu-container-surface", "shared-container-design", "container-size-limits", "caption-anchors", "caption-transforms", "backdrop-transforms", "backdrop-anchors", "backdrop-size", "backdrop-padding", "backdrop-overflow", "background-position", "shared-caption-position", "shared-caption-size", "shared-caption-content", "source-part-styles", "shared-backdrop-layout", "shared-highlight-paint", "main-menu-clipboard", "main-menu-delete", "selection-duplicate", "visual-command", "previous-screen-typography", "font-uses", "dictionary-assets", "splash-assets", "outro-stage", "source-asset-uses", "outro-paint", "outro-image", "stage-asset-use", "file-progress", "file-status-paint", "visual-actions", "canvas-selection", "clipped-visual-focus", "tree-commands", "reusable-insertion", "document-transition", "navigation-map", "design-navigation-targets", "confirmation-design", "source-names", "standard-menu-typography", "assets-search", "main-menu-screen-journey", "image-size", "caption-size-limits", "container-flow", "shared-caption-padding", "caption-overflow", "button-artwork-size", "button-artwork-sampling", "button-artwork-uv", "button-artwork-layout", "button-artwork-mask", "button-artwork-composition",
})


def journal_environments(host):
    qa = tree(files_in(ROOT / "out/qa-installation/.vice-city-studio"))
    retail = tree(files_in(ROOT / "game-data/.vice-city-studio"))
    return {"lease": fingerprint([host, qa]), "full": fingerprint([host, qa, retail])}


def editor_environment():
    """Sample real external inputs once per planning/execution boundary."""
    engine = json.loads((STATE / "engine-build.json").read_bytes())
    host = run_context("", source_identity(engine))
    host.update(machine=socket.gethostname(), nodeExecutable=digest(Path(shutil.which("node"))),
                pythonExecutable=digest(Path(sys.executable)), player=player_state(),
                modules=tree(runtime_packages()))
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
    baseline = json.loads((STATE / "installation.json").read_bytes())
    for folder in ("game-data", "out/qa-installation"):
        actual = inventory(ROOT / folder)
        if actual["sha256"] != baseline["sha256"] or actual["entries"] != baseline["entries"]:
            raise ValueError(f"{folder} differs from the protected resource baseline")
    host["installation"] = baseline["sha256"]
    return journal_environments(host)


def area_identities(areas, environment):
    # Every stopped journey loads the same Vite renderer. Treat that entire
    # bundle, its sources, the shell, service, resources and fixture as shared.
    # The gameplay guest cannot execute on a passing zero-guest journey.
    roots = ("src", "tools", "scripts", "resources", "tests/fixtures",
             "out/studio-build/renderer")
    guest = ROOT / "src/studio/runtime-host/guest"
    shared = [p for folder in roots for p in files_in(ROOT / folder) if not p.is_relative_to(guest)]
    shared.extend(ROOT / name for name in ("Prompt.md", "package.json", "package-lock.json", "tsconfig.json",
                  "components.json", "vite.config.ts", "docs/local-state/installation.json",
                  "docs/local-state/catalogue-build.json", "out/game-builds/wasm-release/src/studio-design.wasm",
                  "out/game-builds/wasm-release/src/studio-design.mjs"))
    # Helpers, unknown files and fixtures default to shared. Known independently
    # invoked scripts are private unless referenced by another check/helper.
    entries = {ROOT / script for script, _ in areas.values()}
    # Standalone product journeys and the shared JS helpers are traversed
    # by reference. New/unreviewed support files stay in the common inputs.
    known_scripts = ("embedded-engine.mjs", "window-caption.mjs", "window-layout.mjs",
                     "geometry-field-journeys.mjs", "resource-typography-fixture.mjs",
                     "main-menu-owners.mjs", "main-menu-rows.mjs", "main-menu-names.mjs",
                     "main-menu-locks.mjs", "document-close.mjs", "element-search.mjs",
                     "clipboard-lease.py", "native_caption.py", "warm_inputs.py", "folder_picker.py")
    entries.update(p for name in known_scripts if (p := ROOT / "tests/e2e" / name).is_file())
    helpers = set(files_in(ROOT / "tests/e2e")) - entries
    shared.extend(helpers)
    # This reference sampler runs only when a journey asks for the HUD Bank
    # source oracle. Include it wherever a script/helper actually names it.
    bank_sampler = ROOT / "tools/bank_font_fixture.py"
    # These are offline readers, scheduler tests or data-only registration.
    # Bind the selected registration below. New/unknown helpers remain shared.
    offline = {ROOT / f for f in ("tools/editor_areas.py", "tools/product_gate.py", "tools/main_menu_inventory.py",
               "scripts/profile_editor_run.py", "scripts/test_verify_editor_batch.py")}
    shared = [p for p in shared if p != bank_sampler and p not in offline]
    common = tree(shared)
    helpers_text = "\n".join(p.read_text(encoding="utf-8") for p in helpers if p.suffix in {".mjs", ".py"})
    sources = {p: p.read_text(encoding="utf-8") for p in entries}
    def linked_scripts(text):
        if re.search(r"\b(?:import|require)\(\s*[^'\"\s]", text):
            return entries
        return {p for p in entries if p.name in text}
    dependencies = {p: linked_scripts(source) for p, source in sources.items()}
    common_entries = linked_scripts(helpers_text)
    results = {}
    for name, (script, assertions) in areas.items():
        selected = set()
        pending = [ROOT / script, *common_entries]
        while pending:
            path = pending.pop()
            if path not in selected:
                selected.add(path)
                pending.extend(dependencies[path] - selected)
        references = helpers_text + "".join(sources[p] for p in selected)
        if bank_sampler.name in references or name == "studio-font-recovery":
            selected.add(bank_sampler)
        inputs = environment["lease" if name in LEASED_AREAS else "full"]
        results[name] = fingerprint([common, inputs, name, script, assertions, tree(selected)])
    return results


def retained(root, name, receipt):
    if not isinstance(receipt, dict) or receipt.get("outcome") != "Passed":
        return False
    try:
        evidence = (root / receipt["evidence"]).resolve()
        if (not evidence.is_relative_to((root / "out/test-runs/editor-only").resolve())
                or evidence.name != name + ".json" or not receipt.get("candidate")
                or type(receipt.get("exitCode")) is not int or receipt["exitCode"] != 0
                or not isinstance(receipt.get("captures"), dict)
                or not receipt.get("dependencies") or not receipt.get("playerBefore")
                or receipt["playerBefore"] != receipt.get("playerAfter")
                or type(receipt.get("gameplaySessionsStarted")) is not int or receipt["gameplaySessionsStarted"] != 0
                or digest(evidence) != receipt["sha256"]):
            return False
        archived = json.loads(evidence.with_suffix(".receipt.json").read_bytes())
        observed = json.loads(evidence.read_bytes())
        return (archived == receipt and observed.get("outcome") == "Passed"
                and type(observed.get("gameplaySessionsStarted")) is int and observed["gameplaySessionsStarted"] == 0
                and all(Path(file).name == file and digest(evidence.parent / file) == sha
                        for file, sha in receipt["captures"].items()))
    except (KeyError, ValueError, TypeError, OSError):
        return False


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
