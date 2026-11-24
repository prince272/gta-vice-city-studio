"""Measure impact scheduling using current real receipts and disposable source copies."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import studio

AREAS = ("main-menu-source", "game-language", "main-menu-placement")


def snapshot(destination):
    root = studio.ROOT
    for name in ("src", "tools", "scripts", "resources", "tests", "out/studio-build",
                 "vendors/wasm-com-br/packages/runtime/src"):
        shutil.copytree(root / name, destination / name, ignore=shutil.ignore_patterns("__pycache__"))
    for name in ("Prompt.md", "package.json", "package-lock.json", "tsconfig.json", "components.json",
                 "vite.config.ts", "vite.guest.config.ts", "docs/coverage.json",
                 "docs/local-state/engine-build.json", "docs/local-state/studio-build.json",
                 "docs/local-state/installation.json", "docs/local-state/catalogue-build.json",
                 "out/game-builds/wasm-release/src/studio-design.mjs", "out/game-builds/wasm-release/src/studio-design.wasm"):
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / name, target)


def probe():
    before = studio.verification_identity()
    spec = studio.digest(studio.ROOT / "Prompt.md")
    environment = studio.editor_environment()
    latest = studio.latest_editor_report()["focusedChecks"]
    keys = studio.area_identities(studio.EDITOR_AREAS, environment)
    valid = studio.accepted_editor_checks(latest, None, spec, keys)
    if not all(name in valid for name in AREAS):
        raise SystemExit("Run the Source, Game Language and Placement batch before measuring.")
    # The child resolves ROOT from the copied tools. Installed inputs and host
    # are held fixed at the measured value. No Studio/game process is launched.
    query = """import json,sys;sys.path.insert(0,'tools');import studio as s
print(json.dumps([s.verification_identity(), s.current(True), s.current(), s.area_identities(s.EDITOR_AREAS,json.loads(sys.argv[1]))]))"""
    scenarios = {
        "guest stylesheet": ("src/studio/runtime-host/guest/viewport.css", b"\nbody { cursor: default; }\n", set()),
        "product verifier": ("tools/product_gate.py", b"\n# changed product-only assertions\n", set()),
        "placement assertion": ("tests/e2e/main-menu-placement.mjs", b"\nassert.ok(evidence.outcome);\n", {"main-menu-placement"}),
        "geometry helper": ("tests/e2e/geometry-field-journeys.mjs", b"\n// changed helper\n", {"main-menu-placement", "main-menu-sizing"}),
        "shared stopped fixture": ("tests/e2e/stopped-editor.mjs", b"\n// changed fixture\n", set(studio.EDITOR_AREAS)),
    }
    results = {}
    with tempfile.TemporaryDirectory() as location:
        root = Path(location)
        snapshot(root)
        def read():
            return json.loads(subprocess.check_output([sys.executable, "-c", query, json.dumps(environment)], cwd=root))
        assert read() == [before, True, True, keys], "Copy must reproduce every input digest"
        for label, (name, delta, expected) in scenarios.items():
            path = root / name
            original = path.read_bytes()
            path.write_bytes(original + delta)
            identity, renderer, product, changed = read()
            path.write_bytes(original)
            invalid = {k for k in keys if keys[k] != changed[k]}
            assert identity != before and invalid == expected, (label, invalid.symmetric_difference(expected))
            assert renderer and product == (label != "guest stylesheet")
            matches = studio.accepted_editor_checks(latest, None, spec, changed)
            formal = studio.accepted_editor_checks(latest, identity, spec, changed)
            assert not formal and set(AREAS) & matches.keys() == set(AREAS) - expected
            results[label] = dict(changedAreas=sorted(invalid), reusableMeasuredAreas=sorted(set(AREAS) & matches.keys()),
                                  exactMatches=len(formal), rendererCurrent=renderer, wholeBuildCurrent=product)
    assert studio.verification_identity() == before
    print(json.dumps(dict(candidate=before, originalCandidates={n:valid[n]["candidate"] for n in AREAS},
                          scenarios=results), indent=2))


if __name__ == "__main__":
    probe()
