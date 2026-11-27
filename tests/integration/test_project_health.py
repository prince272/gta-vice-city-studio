"""Exercise the read-only preflight against disposable checkout metadata."""
import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import candidate
import project_health as health
from installation import digest


class ProjectHealth(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.enterContext(patch.object(health, "ROOT", self.root))
        self.enterContext(patch.multiple(candidate, ROOT=self.root, STATE=self.root / "docs/local-state"))
        self.enterContext(patch.object(health.shutil, "which", return_value=None))
        self.enterContext(patch.object(health.build, "program", side_effect=StopIteration))

    def write(self, path, value):
        path = self.root / path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value), encoding="utf-8")

    def dependencies(self):
        manifest = {"dependencies": {"example": "1.0.0"}, "devDependencies": {"@test/tool": "^2.0.0"}}
        packages = {"": manifest, "node_modules/example": {"version": "1.0.0"},
                    "node_modules/@test/tool": {"version": "2.1.0"}}
        self.write("package.json", manifest)
        self.write("package-lock.json", {"packages": packages})
        for name in ("node_modules/example", "node_modules/@test/tool"):
            self.write(f"{name}/package.json", packages[name])
        return packages

    def test_matching_and_drifted_direct_versions(self):
        packages = self.dependencies()
        self.assertEqual(health.dependency_check(self.root)["status"], "PASS")
        self.write("node_modules/example/package.json", {"version": "registry-credential-example"})
        report = health.dependency_check(self.root)
        self.assertEqual(report["issues"], ["example: installed version differs from lock"])
        self.assertEqual(report["status"], "FAIL")
        self.assertNotIn("registry-credential-example", json.dumps(report))
        packages["node_modules/example"]["version"] = "1.0.1"
        self.write("node_modules/example/package.json", {"version": "1.0.1"})
        self.write("package-lock.json", {"packages": packages})
        self.assertIn("example: resolved lock version differs from exact manifest pin",
                      health.dependency_check(self.root)["issues"])

    def test_declaration_drift_and_missing_installed_scoped_package(self):
        packages = self.dependencies()
        packages[""]["dependencies"] = {}
        self.write("package-lock.json", {"packages": packages})
        (self.root / "node_modules/@test/tool/package.json").unlink()
        issues = health.dependency_check(self.root)["issues"]
        self.assertIn("dependencies: manifest and lock declarations differ", issues)
        self.assertIn("@test/tool: installed metadata missing or unreadable", issues)

    def test_empty_checkout_returns_structured_failures_and_does_not_create_files(self):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            self.assertEqual(health.doctor(as_json=True), 1)
        report = json.loads(output.getvalue())
        self.assertEqual(report["status"], "FAIL")
        rows = {row["id"]: row for row in report["checks"]}
        for key in ("pin.engine", "pin.sdk", "files.retail", "files.qa", "npm.direct", "build.engine", "build.renderer", "host.node"):
            self.assertEqual(rows[key]["status"], "FAIL")
            self.assertTrue(rows[key]["nextAction"])
        self.assertIn("gta-vc.exe", rows["files.retail"]["missing"])
        self.assertIn(".vice-city-studio/installation.json", rows["files.qa"]["missing"])
        self.assertEqual(list(self.root.iterdir()), [])

    def test_engine_patch_and_design_output_drift(self):
        build_dir = "out/game-builds/wasm-release"
        patch_path = "tools/patches/studio-diagnostics.patch"
        design_path = f"{build_dir}/src/studio-design.wasm"
        files = [patch_path, design_path, f"{build_dir}/compile_commands.json",
                 *(f"{build_dir}/src/{name}" for name in ("studio-design.mjs", "reVC.js", "reVC.wasm"))]
        for index, path in enumerate(files):
            self.write(path, index)
        patch_hash, design, flags, loader, game_js, game_wasm = (digest(self.root / path) for path in files)
        self.write("docs/local-state/engine-build.json", dict(upstream=health.build.PIN, sdk=health.build.SDK_PIN,
            patch=patch_hash, compileCommands=flags, design=design, designLoader=loader,
            artifacts={"reVC.js": game_js, "reVC.wasm": game_wasm}))
        self.assertEqual(health.engine_build_check(self.root)["status"], "PASS")
        self.write(patch_path, "changed patch")
        self.assertEqual(health.engine_build_check(self.root)["status"], "FAIL")
        self.write(patch_path, 0)
        self.write(design_path, "changed Design")
        self.assertEqual(health.engine_build_check(self.root)["status"], "FAIL")

    def test_renderer_source_and_output_drift(self):
        self.dependencies()
        self.write("src/core/fixture.ts", 1)
        self.write("out/studio-build/renderer/index.html", 1)
        self.write("docs/local-state/studio-build.json",
                   {"renderer": {"inputs": candidate.inputs(True), "compiled": candidate.compiled(True)}})

        def status():
            return next(row for row in health.health_report()["checks"] if row["id"] == "build.renderer")["status"]

        self.assertEqual(status(), "PASS")
        self.write("src/core/fixture.ts", 2)
        self.assertEqual(status(), "FAIL")
        self.write("src/core/fixture.ts", 1)
        self.write("out/studio-build/renderer/index.html", 2)
        self.assertEqual(status(), "FAIL")
        self.write("docs/local-state/studio-build.json", ["malformed"])
        self.assertEqual(status(), "FAIL")


if __name__ == "__main__":
    unittest.main()
