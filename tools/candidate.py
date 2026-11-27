"""Fingerprint the actual renderer inputs and emitted bytes for evidence reuse."""
import hashlib
import json
from pathlib import Path
from storage import ROOT, STATE, save
from installation import digest
from development_evidence import BASELINE


def export_only_input(relative):
    """Independent package verification inputs never consumed by a Gate A host."""
    path = Path(relative)
    return path == Path("tools/browser_evidence.py") or any(
        path.is_relative_to(folder) for folder in ("tools/web_zip", "tests/web_zip"))


def tree(files):
    h = hashlib.sha256()
    for file in sorted(files):
        if file.is_file():
            h.update(file.relative_to(ROOT).as_posix().encode() + b"\0")
            h.update(bytes.fromhex(digest(file)))
    return h.hexdigest()


def inputs(editor_only=False):
    files = [ROOT / p for p in ("package.json", "package-lock.json", "tsconfig.json",
             "components.json", "vite.config.ts", "vite.guest.config.ts",
             "out/game-builds/wasm-release/src/studio-design.mjs")]
    files.extend((ROOT / "resources/catalogue").glob("*.json"))
    for folder in ("src/core", "src/designer", "src/studio/renderer", "src/studio/runtime-host/guest",
                   "vendors/wasm-com-br/packages/runtime/src"):
        files.extend((ROOT / folder).rglob("*"))
    if editor_only:
        guest_roots = [ROOT / "src/studio/runtime-host/guest", ROOT / "vendors/wasm-com-br/packages/runtime/src"]
        files = [p for p in files if p != ROOT / "vite.guest.config.ts"
                 and not any(p.is_relative_to(folder) for folder in guest_roots)]
    return tree(files)


def verification_identity(gate="A"):
    studio_build = ROOT / "docs/local-state/studio-build.json"
    files=[ROOT/p for p in ("Prompt.md","build/icon.ico","package-lock.json","vite.config.ts","vite.guest.config.ts",
                            "package.json","docs/local-state/engine-build.json")]
    files.append(studio_build)
    # These directories are reserved for independent package verification and
    # are outside the Studio and adapted-engine build inputs. Changes to shared
    # code, manifests or tests are still treated as affecting Gate A.
    for directory in ("src","tests","tools","scripts","resources","vendors/wasm-com-br/packages/runtime/src"):
        files.extend(p for p in (ROOT/directory).rglob("*") if "__pycache__" not in p.parts)
    if gate in {"A", "editor"}:
        files = [p for p in files if not export_only_input(p.relative_to(ROOT))]
    renderer_build = None
    if gate == "editor":
        guest_dir = ROOT / "src/studio/runtime-host/guest"
        files = [p for p in files if p != ROOT / "vite.guest.config.ts" and not p.is_relative_to(guest_dir)]
        if studio_build.is_file():
            recorded = json.loads(studio_build.read_bytes())
            if isinstance(recorded, dict) and "renderer" in recorded:
                files.remove(studio_build)
                renderer_build = recorded["renderer"]
    files.extend(ROOT / name for name in ("tsconfig.json", "components.json"))
    # Include the reviewed requirement mapping without hashing mutable results.
    coverage = json.loads((ROOT / "docs/coverage.json").read_bytes())["requirements"]
    mappings = {key: {k: value for k, value in row.items()
                      if k in {"editorAcceptance", "blocker", "delivery", "runtimeAcceptance"}} for key, row in coverage.items()}
    if gate in {"A", "editor"}:
        for key in tuple(mappings):
            mapping = mappings[key]
            if coverage[key].get("gate") == "B":
                del mappings[key]
                continue
            if "delivery" in mapping:
                mapping["delivery"] = {k: v for k, v in mapping["delivery"].items() if k != "webZip"}
    files.append(ROOT / "docs/defects.json")
    identity = BASELINE + tree(files) + json.dumps(mappings, sort_keys=True)
    if gate == "editor":
        identity += json.dumps({"stoppedEditorRenderer": renderer_build}, sort_keys=True)
    return hashlib.sha256(identity.encode()).hexdigest()


def compiled(editor_only=False):
    files = []
    for folder in (("renderer",) if editor_only else ("renderer", "guest")):
        path = ROOT / "out/studio-build" / folder
        if not (path / "index.html").exists():
            return None
        files.extend(path.rglob("*"))
    return tree(files)


def current(editor_only=False):
    path = STATE / "studio-build.json"
    if not path.is_file():
        return False
    recorded = json.loads(path.read_text())
    if editor_only and "renderer" in recorded:
        recorded = recorded["renderer"]
    else:
        editor_only = False
    return (recorded.get("compiled") is not None and recorded["compiled"] == compiled(editor_only)
            and recorded.get("inputs") == inputs(editor_only))


if __name__ == "__main__":
    built = compiled()
    if not built:
        raise SystemExit("Expected both renderer and game-host outputs")
    save(STATE / "studio-build.json", dict(inputs=inputs(), compiled=built,
         renderer=dict(inputs=inputs(True), compiled=compiled(True))))
