"""Fingerprint the actual renderer inputs and emitted bytes for evidence reuse."""
import hashlib
import json
from storage import ROOT, STATE, save
from installation import digest


def tree(files):
    h = hashlib.sha256()
    for file in sorted(files):
        if file.is_file():
            h.update(file.relative_to(ROOT).as_posix().encode() + b"\0")
            h.update(bytes.fromhex(digest(file)))
    return h.hexdigest()


def inputs():
    files = [ROOT / p for p in ("package.json", "package-lock.json", "tsconfig.json",
             "components.json", "vite.config.ts", "vite.guest.config.ts",
             "out/game-builds/wasm-release/src/studio-design.mjs","resources/catalogue/main-menu-fields.json",
             "resources/catalogue/preview-sizes.json","resources/catalogue/main-menu-parts.json",
             "resources/catalogue/element-presets.json",
             "resources/catalogue/frontend-image-resources.json",
             "resources/catalogue/menu-caption-format.json","resources/catalogue/main-menu-appearance.json")]
    for folder in ("src/core", "src/designer", "src/studio/renderer", "src/studio/runtime-host/guest",
                   "vendors/wasm-com-br/packages/runtime/src"):
        files.extend((ROOT / folder).rglob("*"))
    return tree(files)


def verification_identity():
    files=[ROOT/p for p in ("Prompt.md","package-lock.json","vite.config.ts","vite.guest.config.ts",
                            "package.json","docs/local-state/engine-build.json","docs/local-state/studio-build.json")]
    for directory in ("src","tests","tools","resources"):
        files.extend(p for p in (ROOT/directory).rglob("*") if "__pycache__" not in p.parts)
    return tree(files)


def compiled():
    files = []
    for folder in ("renderer", "guest"):
        path = ROOT / "out/studio-build" / folder
        if not (path / "index.html").exists():
            return None
        files.extend(path.rglob("*"))
    return tree(files)


def current():
    path = STATE / "studio-build.json"
    if not path.is_file():
        return False
    recorded = json.loads(path.read_text())
    return recorded == dict(inputs=inputs(), compiled=compiled()) and recorded["compiled"] is not None


if __name__ == "__main__":
    built = compiled()
    if not built:
        raise SystemExit("Expected both renderer and game-host outputs")
    save(STATE / "studio-build.json", dict(inputs=inputs(), compiled=built))
