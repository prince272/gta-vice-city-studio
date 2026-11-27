"""Fingerprint the actual renderer inputs and emitted bytes for evidence reuse."""
import hashlib
import json
from storage import ROOT, STATE, save
from installation import digest
from development_evidence import BASELINE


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


def verification_identity():
    files=[ROOT/p for p in ("Prompt.md","build/icon.ico","package-lock.json","vite.config.ts","vite.guest.config.ts",
                            "package.json","docs/local-state/engine-build.json","docs/local-state/studio-build.json")]
    for directory in ("src","tests","tools","scripts","resources","vendors/wasm-com-br/packages/runtime/src"):
        files.extend(p for p in (ROOT/directory).rglob("*") if "__pycache__" not in p.parts)
    files.extend(ROOT / name for name in ("tsconfig.json", "components.json"))
    # Include the reviewed requirement mapping without hashing mutable results.
    coverage = json.loads((ROOT / "docs/coverage.json").read_bytes())["requirements"]
    mappings = {key: {k: row[k] for k in ("requiredAreas", "mapping", "assertions") if k in row}
                for key, data in coverage.items() if (row := data.get("editorAcceptance"))}
    return hashlib.sha256((BASELINE + tree(files) + json.dumps(mappings, sort_keys=True)).encode()).hexdigest()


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
